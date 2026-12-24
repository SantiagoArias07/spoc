import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { runApprove, runReject, type Tty } from "../src/approvals-cli";
import { Approvals } from "../src/core/approvals";
import { openOperationalDb } from "../src/core/db";
import type { ToolContext } from "../src/tools/registry";

const dbs: ReturnType<typeof openOperationalDb>[] = [];
afterEach(() => {
  for (const db of dbs.splice(0)) db.close();
});

/** A context that only wires config + approvals — all that the approvals CLI touches. */
function context(readOnly = false): ToolContext {
  const db = openOperationalDb({ dataDir: mkdtempSync(join(tmpdir(), "arco-cli-")) });
  dbs.push(db);
  return { config: { readOnly }, approvals: new Approvals(db) } as unknown as ToolContext;
}

const noTty: Tty = { isTty: false, ask: async () => "unused" };
const tty = (answer: string): Tty => ({ isTty: true, ask: async () => answer });

const pending = (ctx: ToolContext) =>
  ctx.approvals.create({
    tool: "memory_propose_update",
    tier: "T2",
    caller: "mcp",
    action: {},
    summary: "change perfil/metas.md",
  });

describe("approvals CLI gate", () => {
  it("refuses to approve without a TTY and applies nothing", async () => {
    const ctx = context();
    const approval = pending(ctx);
    let applied = false;
    const outcome = await runApprove(approval.id, ctx, noTty, {
      memory_propose_update: async () => {
        applied = true;
        return {};
      },
    });
    expect(outcome.ok).toBe(false);
    expect(outcome.message).toMatch(/interactive terminal/);
    expect(applied).toBe(false);
    expect(ctx.approvals.get(approval.id)?.status).toBe("pending");
  });

  it("refuses to approve when the typed id does not match", async () => {
    const ctx = context();
    const approval = pending(ctx);
    const outcome = await runApprove(approval.id, ctx, tty("999"), {
      memory_propose_update: async () => ({}),
    });
    expect(outcome.ok).toBe(false);
    expect(outcome.message).toMatch(/did not match/);
    expect(ctx.approvals.get(approval.id)?.status).toBe("pending");
  });

  it("applies when the id is retyped at an interactive terminal", async () => {
    const ctx = context();
    const approval = pending(ctx);
    let applied = false;
    const outcome = await runApprove(approval.id, ctx, tty(String(approval.id)), {
      memory_propose_update: async () => {
        applied = true;
        return { commit: "abc" };
      },
    });
    expect(outcome.ok).toBe(true);
    expect(applied).toBe(true);
    expect(ctx.approvals.get(approval.id)?.status).toBe("applied");
  });

  it("refuses to reject without a TTY", async () => {
    const ctx = context();
    const approval = pending(ctx);
    const outcome = await runReject(approval.id, ctx, noTty);
    expect(outcome.ok).toBe(false);
    expect(ctx.approvals.get(approval.id)?.status).toBe("pending");
  });

  it("rejects when confirmed at an interactive terminal", async () => {
    const ctx = context();
    const approval = pending(ctx);
    const outcome = await runReject(approval.id, ctx, tty(String(approval.id)));
    expect(outcome.ok).toBe(true);
    expect(ctx.approvals.get(approval.id)?.status).toBe("rejected");
  });
});
