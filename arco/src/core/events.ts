import type Database from "better-sqlite3";

export type Outcome =
  "ok" | "error" | "pending_approval" | "forbidden" | "read_only" | "applied" | "rejected";

export interface EventInput {
  caller: string;
  tool: string;
  tier: string;
  /** Call arguments; summarized and truncated before storage (never full bodies or secrets). */
  argsSummary: unknown;
  outcome: Outcome;
  approvalId?: number | null;
  resultSummary?: unknown;
  durationMs: number;
}

export interface EventRecord {
  id: number;
  ts: string;
  caller: string;
  tool: string;
  tier: string;
  argsSummary: unknown;
  outcome: string;
  approvalId: number | null;
  resultSummary: unknown;
  durationMs: number;
}

interface EventDbRow {
  id: number;
  ts: string;
  caller: string;
  tool: string;
  tier: string;
  args_summary: string;
  outcome: string;
  approval_id: number | null;
  result_summary: string | null;
  duration_ms: number;
}

/** Recursively truncate long strings so the log can never hold whole notes or secrets. */
export function summarize(value: unknown, maxStringLength = 200): unknown {
  if (typeof value === "string") {
    return value.length > maxStringLength
      ? `${value.slice(0, maxStringLength)}…(${value.length})`
      : value;
  }
  if (Array.isArray(value))
    return value.slice(0, 20).map((item) => summarize(item, maxStringLength));
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value)) out[key] = summarize(item, maxStringLength);
    return out;
  }
  return value;
}

/** The append-only record of everything ARCO does (docs/SECURITY.md, AGENTS.md rule 7). */
export class EventLog {
  constructor(private readonly db: Database.Database) {}

  record(event: EventInput): number {
    const info = this.db
      .prepare(
        `INSERT INTO events (ts, caller, tool, tier, args_summary, outcome, approval_id, result_summary, duration_ms)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        new Date().toISOString(),
        event.caller,
        event.tool,
        event.tier,
        JSON.stringify(summarize(event.argsSummary)),
        event.outcome,
        event.approvalId ?? null,
        event.resultSummary === undefined ? null : JSON.stringify(summarize(event.resultSummary)),
        event.durationMs,
      );
    return Number(info.lastInsertRowid);
  }

  list(filter: { tool?: string; limit?: number } = {}): EventRecord[] {
    const limit = filter.limit ?? 100;
    const rows = (
      filter.tool
        ? this.db
            .prepare("SELECT * FROM events WHERE tool = ? ORDER BY id DESC LIMIT ?")
            .all(filter.tool, limit)
        : this.db.prepare("SELECT * FROM events ORDER BY id DESC LIMIT ?").all(limit)
    ) as EventDbRow[];
    return rows.map((row) => ({
      id: row.id,
      ts: row.ts,
      caller: row.caller,
      tool: row.tool,
      tier: row.tier,
      argsSummary: JSON.parse(row.args_summary),
      outcome: row.outcome,
      approvalId: row.approval_id,
      resultSummary: row.result_summary ? JSON.parse(row.result_summary) : null,
      durationMs: row.duration_ms,
    }));
  }
}
