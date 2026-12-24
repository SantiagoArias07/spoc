import type { Applier, Approval } from "./core/approvals";
import type { ToolContext } from "./tools/registry";

/** Minimal terminal abstraction so the gate can be tested without a real TTY. */
export interface Tty {
  readonly isTty: boolean;
  ask(question: string): Promise<string>;
}

export interface CliOutcome {
  ok: boolean;
  message: string;
}

const fail = (message: string): CliOutcome => ({ ok: false, message });
const done = (message: string): CliOutcome => ({ ok: true, message });

export function renderApproval(approval: Approval): string {
  // The summary contains proposed (possibly model- or externally-sourced) content, so
  // box and indent it. That way it cannot forge the header/footer lines of this message
  // and make Santiago approve something other than what he thinks he is approving.
  const boxed = approval.summary
    .split("\n")
    .map((line) => `  │ ${line}`)
    .join("\n");
  return [
    `Approval #${approval.id} · ${approval.tool} · ${approval.tier} · ${approval.status}`,
    `requested by ${approval.caller}, expires ${approval.expiresAt}`,
    "  ┌─ proposed change (untrusted content) ─",
    boxed,
    "  └─",
  ].join("\n");
}

/**
 * Approve an approval, but ONLY from an interactive terminal where Santiago retypes
 * the id. Without a TTY (e.g. a non-interactive agent shell) it refuses and applies
 * nothing — so only Santiago, at his own terminal, can approve.
 */
export async function runApprove(
  id: number,
  ctx: ToolContext,
  tty: Tty,
  appliers: Record<string, Applier>,
): Promise<CliOutcome> {
  const approval = ctx.approvals.get(id);
  if (!approval) return fail(`approval ${id} not found`);
  if (approval.status !== "pending") return fail(`approval ${id} is ${approval.status}`);
  if (ctx.config.readOnly)
    return fail(`ARCO_READ_ONLY is set; approving is blocked. Approval ${id} stays pending.`);
  if (!tty.isTty)
    return fail("approvals require an interactive terminal (no TTY); nothing applied");
  const answer = await tty.ask(`Type the id (${id}) to approve: `);
  if (answer.trim() !== String(id)) return fail("confirmation did not match; nothing applied");
  try {
    const applied = await ctx.approvals.approve(id, appliers);
    return done(`approved #${id} → ${applied.status}: ${JSON.stringify(applied.result)}`);
  } catch (error) {
    // Apply failed (e.g. the note changed since the proposal). Show the message, not a stack.
    return fail(error instanceof Error ? error.message : String(error));
  }
}

/** Reject an approval, with the same interactive-terminal gate as {@link runApprove}. */
export async function runReject(id: number, ctx: ToolContext, tty: Tty): Promise<CliOutcome> {
  const approval = ctx.approvals.get(id);
  if (!approval) return fail(`approval ${id} not found`);
  if (approval.status !== "pending") return fail(`approval ${id} is ${approval.status}`);
  if (!tty.isTty)
    return fail("approvals require an interactive terminal (no TTY); nothing changed");
  const answer = await tty.ask(`Type the id (${id}) to reject: `);
  if (answer.trim() !== String(id)) return fail("confirmation did not match; nothing changed");
  ctx.approvals.reject(id);
  return done(`rejected #${id}`);
}
