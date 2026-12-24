/** Risk tiers (see docs/SECURITY.md). A tool's tier is fixed and never set by its caller. */
export const Tier = { T0: "T0", T1: "T1", T2: "T2", T3: "T3" } as const;
export type Tier = (typeof Tier)[keyof typeof Tier];

/**
 * Tools that must never exist as runnable tools (the ⛔ row of SECURITY.md:
 * moving money, handling credentials, locks/alarms, deleting accounts). Empty in
 * M1 because no such tool is defined — the check exists so the path is real and tested.
 */
export const FORBIDDEN_TOOLS: ReadonlySet<string> = new Set<string>();

export type Decision = "execute" | "approve" | "forbidden" | "read_only_block";

export interface PolicyInput {
  tier: Tier;
  toolName: string;
  readOnly: boolean;
}

/**
 * Decide what happens to a tool call. Pure and total:
 * - forbidden tools are always refused;
 * - under ARCO_READ_ONLY only T0 runs, everything else is blocked;
 * - T0/T1 execute; T2/T3 need an approval.
 */
export function decide(
  input: PolicyInput,
  forbidden: ReadonlySet<string> = FORBIDDEN_TOOLS,
): Decision {
  if (forbidden.has(input.toolName)) return "forbidden";
  if (input.readOnly) return input.tier === "T0" ? "execute" : "read_only_block";
  if (input.tier === "T0" || input.tier === "T1") return "execute";
  return "approve";
}
