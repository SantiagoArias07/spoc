import type { z } from "zod";
import type { Applier, Approvals } from "../core/approvals";
import type { Config } from "../core/config";
import type { EventLog, Outcome } from "../core/events";
import { decide, type Tier } from "../core/policy";
import type { JobStore } from "../jobs/store";
import type { VaultIndex } from "../memory/index";
import type { Vault } from "../memory/vault";

export type Caller = "cli" | "mcp" | "routine";

/** Everything a tool handler is allowed to touch. Built once per process (see context.ts). */
export interface ToolContext {
  config: Config;
  caller: Caller;
  vault: Vault;
  index: VaultIndex;
  events: EventLog;
  approvals: Approvals;
  jobs: JobStore;
}

export type ToolResult =
  | { kind: "ok"; output: unknown }
  | { kind: "pending_approval"; approvalId: number; summary: string }
  | { kind: "error"; message: string };

export interface ToolSpec {
  name: string;
  title: string;
  description: string;
  tier: Tier;
  input: z.ZodType;
  output: z.ZodType;
}

/** Logic for an approval (T2/T3) tool: describe the change, then apply it once approved. */
export interface ApprovalLogic<In, Out> {
  prepare(input: In, ctx: ToolContext): Promise<{ summary: string; action: unknown }>;
  apply(action: unknown, ctx: ToolContext): Promise<Out>;
}

export interface RegisteredTool {
  readonly spec: ToolSpec;
  readonly isApprovalTool: boolean;
  /** The single entry point. Threads input validation → policy → execute/approve → events. */
  invoke(rawArgs: unknown, ctx: ToolContext): Promise<ToolResult>;
  /** Run the stored action of an approved request. Throws for non-approval tools. */
  apply(action: unknown, ctx: ToolContext): Promise<unknown>;
}

type ExecFn = (input: unknown, ctx: ToolContext) => Promise<unknown>;
type InternalImpl =
  | { kind: "exec"; run: ExecFn }
  | {
      kind: "approval";
      prepare: (input: unknown, ctx: ToolContext) => Promise<{ summary: string; action: unknown }>;
      apply: (action: unknown, ctx: ToolContext) => Promise<unknown>;
    };

const registry = new Map<string, RegisteredTool>();

const zodMessage = (error: z.ZodError): string =>
  error.issues.map((issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`).join("; ");

function createRegistered(spec: ToolSpec, impl: InternalImpl): RegisteredTool {
  const record = (
    ctx: ToolContext,
    outcome: Outcome,
    startedAt: number,
    extra: { args?: unknown; result?: unknown; approvalId?: number } = {},
  ): void => {
    ctx.events.record({
      caller: ctx.caller,
      tool: spec.name,
      tier: spec.tier,
      argsSummary: extra.args ?? null,
      outcome,
      approvalId: extra.approvalId ?? null,
      resultSummary: extra.result,
      durationMs: Date.now() - startedAt,
    });
  };

  return {
    spec,
    isApprovalTool: impl.kind === "approval",

    async invoke(rawArgs, ctx) {
      const startedAt = Date.now();
      const parsed = spec.input.safeParse(rawArgs);
      if (!parsed.success) {
        const message = zodMessage(parsed.error);
        record(ctx, "error", startedAt, { result: { error: message } });
        return { kind: "error", message };
      }
      const args = parsed.data;

      const decision = decide({
        tier: spec.tier,
        toolName: spec.name,
        readOnly: ctx.config.readOnly,
      });

      if (decision === "forbidden") {
        record(ctx, "forbidden", startedAt, { args });
        return { kind: "error", message: `tool ${spec.name} is forbidden` };
      }
      if (decision === "read_only_block") {
        record(ctx, "read_only", startedAt, { args });
        return { kind: "error", message: `ARCO_READ_ONLY blocks ${spec.tier} tool ${spec.name}` };
      }

      if (decision === "approve") {
        if (impl.kind !== "approval") {
          const message = `tool ${spec.name} needs approval but defines no approval logic`;
          record(ctx, "error", startedAt, { args, result: { error: message } });
          return { kind: "error", message };
        }
        try {
          const { summary, action } = await impl.prepare(args, ctx);
          const approval = ctx.approvals.create({
            tool: spec.name,
            tier: spec.tier as "T2" | "T3",
            caller: ctx.caller,
            action,
            summary,
          });
          record(ctx, "pending_approval", startedAt, { args, approvalId: approval.id });
          return { kind: "pending_approval", approvalId: approval.id, summary };
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          record(ctx, "error", startedAt, { args, result: { error: message } });
          return { kind: "error", message };
        }
      }

      // decision === "execute" (T0/T1)
      try {
        const run = impl.kind === "exec" ? impl.run : impl.apply;
        const output = spec.output.parse(await run(args, ctx));
        record(ctx, "ok", startedAt, { args, result: output });
        return { kind: "ok", output };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        record(ctx, "error", startedAt, { args, result: { error: message } });
        return { kind: "error", message };
      }
    },

    async apply(action, ctx) {
      if (impl.kind !== "approval") throw new Error(`tool ${spec.name} is not an approval tool`);
      return impl.apply(action, ctx);
    },
  };
}

function register(tool: RegisteredTool): RegisteredTool {
  if (registry.has(tool.spec.name)) throw new Error(`tool ${tool.spec.name} already registered`);
  registry.set(tool.spec.name, tool);
  return tool;
}

interface BaseSpec<In, Out> {
  name: string;
  title: string;
  description: string;
  input: z.ZodType<In>;
  output: z.ZodType<Out>;
}

export function defineTool<In, Out>(
  spec: BaseSpec<In, Out> & { tier: "T0" | "T1" },
  run: (input: In, ctx: ToolContext) => Promise<Out>,
): RegisteredTool;
export function defineTool<In, Out>(
  spec: BaseSpec<In, Out> & { tier: "T2" | "T3" },
  logic: ApprovalLogic<In, Out>,
): RegisteredTool;
export function defineTool<In, Out>(
  spec: BaseSpec<In, Out> & { tier: Tier },
  impl: ((input: In, ctx: ToolContext) => Promise<Out>) | ApprovalLogic<In, Out>,
): RegisteredTool {
  const internal: InternalImpl =
    typeof impl === "function"
      ? { kind: "exec", run: impl as ExecFn }
      : {
          kind: "approval",
          prepare: impl.prepare as (
            input: unknown,
            ctx: ToolContext,
          ) => Promise<{ summary: string; action: unknown }>,
          apply: impl.apply as (action: unknown, ctx: ToolContext) => Promise<unknown>,
        };
  return register(createRegistered(spec as ToolSpec, internal));
}

export function listTools(): RegisteredTool[] {
  return [...registry.values()].sort((a, b) => a.spec.name.localeCompare(b.spec.name));
}

export function getTool(name: string): RegisteredTool | undefined {
  return registry.get(name);
}

/** Appliers for every approval tool, bound to a context, for Approvals.approve. */
export function appliers(ctx: ToolContext): Record<string, Applier> {
  const out: Record<string, Applier> = {};
  for (const tool of registry.values()) {
    if (!tool.isApprovalTool) continue;
    out[tool.spec.name] = (action) =>
      ctx.config.readOnly
        ? Promise.reject(new Error(`ARCO_READ_ONLY blocks applying ${tool.spec.name}`))
        : tool.apply(action, ctx);
  }
  return out;
}

/** Test helper: forget all registered tools. */
export function resetRegistry(): void {
  registry.clear();
}
