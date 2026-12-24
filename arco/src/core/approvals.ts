import type Database from "better-sqlite3";
import type { EventLog, Outcome } from "./events";

export type ApprovalStatus = "pending" | "approved" | "rejected" | "expired" | "applied" | "failed";

const DAY_MS = 24 * 60 * 60 * 1000;

export interface ApprovalInput {
  tool: string;
  tier: "T2" | "T3";
  caller: string;
  /** The exact action to run on approval (validated tool input plus any precomputed effect). */
  action: unknown;
  /** Human-readable "what will happen", shown by `arco approvals list`. */
  summary: string;
  /** Time to live; defaults to 24h (SECURITY.md rule 3). */
  ttlMs?: number;
}

export interface Approval {
  id: number;
  createdAt: string;
  expiresAt: string;
  status: ApprovalStatus;
  tool: string;
  tier: string;
  caller: string;
  action: unknown;
  summary: string;
  decidedAt: string | null;
  result: unknown;
}

/** Runs the stored action of an approved T2/T3 request. Supplied by the tool layer. */
export type Applier = (action: unknown) => Promise<unknown>;

interface ApprovalDbRow {
  id: number;
  created_at: string;
  expires_at: string;
  status: ApprovalStatus;
  tool: string;
  tier: string;
  caller: string;
  action_json: string;
  summary: string;
  decided_at: string | null;
  result_json: string | null;
}

function toApproval(row: ApprovalDbRow): Approval {
  return {
    id: row.id,
    createdAt: row.created_at,
    expiresAt: row.expires_at,
    status: row.status,
    tool: row.tool,
    tier: row.tier,
    caller: row.caller,
    action: JSON.parse(row.action_json),
    summary: row.summary,
    decidedAt: row.decided_at,
    result: row.result_json ? JSON.parse(row.result_json) : null,
  };
}

/**
 * Pending approvals for T2/T3 actions. Approving is the ONLY path that runs a T2/T3
 * side effect, and it runs through the tool's own code so events and commits happen
 * exactly as for a direct write. Nothing executes without Santiago's decision.
 */
export class Approvals {
  private readonly now: () => Date;
  private readonly events: EventLog | undefined;

  constructor(
    private readonly db: Database.Database,
    options: { events?: EventLog; now?: () => Date } = {},
  ) {
    this.now = options.now ?? (() => new Date());
    this.events = options.events;
  }

  private log(approval: Approval, outcome: Outcome): void {
    this.events?.record({
      caller: approval.caller,
      tool: approval.tool,
      tier: approval.tier,
      argsSummary: { approvalId: approval.id },
      outcome,
      approvalId: approval.id,
      durationMs: 0,
    });
  }

  create(input: ApprovalInput): Approval {
    const createdAt = this.now();
    const expiresAt = new Date(createdAt.getTime() + (input.ttlMs ?? DAY_MS));
    const info = this.db
      .prepare(
        `INSERT INTO approvals (created_at, expires_at, status, tool, tier, caller, action_json, summary)
         VALUES (?, ?, 'pending', ?, ?, ?, ?, ?)`,
      )
      .run(
        createdAt.toISOString(),
        expiresAt.toISOString(),
        input.tool,
        input.tier,
        input.caller,
        JSON.stringify(input.action),
        input.summary,
      );
    return this.require(Number(info.lastInsertRowid));
  }

  /** Fetch an approval, flipping it to `expired` if its TTL has passed while pending. */
  get(id: number): Approval | undefined {
    const row = this.db.prepare("SELECT * FROM approvals WHERE id = ?").get(id) as
      | ApprovalDbRow
      | undefined;
    if (!row) return undefined;
    if (row.status === "pending" && Date.parse(row.expires_at) <= this.now().getTime()) {
      this.db
        .prepare("UPDATE approvals SET status = 'expired' WHERE id = ? AND status = 'pending'")
        .run(id);
      row.status = "expired";
    }
    return toApproval(row);
  }

  list(filter: { status?: ApprovalStatus } = {}): Approval[] {
    this.expireStale();
    const rows = (
      filter.status
        ? this.db
            .prepare("SELECT * FROM approvals WHERE status = ? ORDER BY id DESC")
            .all(filter.status)
        : this.db.prepare("SELECT * FROM approvals ORDER BY id DESC").all()
    ) as ApprovalDbRow[];
    return rows.map(toApproval);
  }

  reject(id: number): Approval {
    const current = this.require(id);
    if (current.status !== "pending") throw new Error(`approval ${id} is ${current.status}`);
    this.db
      .prepare("UPDATE approvals SET status = 'rejected', decided_at = ? WHERE id = ?")
      .run(this.now().toISOString(), id);
    const rejected = this.require(id);
    this.log(rejected, "rejected");
    return rejected;
  }

  /** Approve and run the stored action via its tool applier. Throws if not pending. */
  async approve(id: number, appliers: Record<string, Applier>): Promise<Approval> {
    const current = this.require(id);
    if (current.status !== "pending") throw new Error(`approval ${id} is ${current.status}`);
    this.db
      .prepare("UPDATE approvals SET status = 'approved', decided_at = ? WHERE id = ?")
      .run(this.now().toISOString(), id);

    const applier = appliers[current.tool];
    if (!applier) {
      this.log(this.finish(id, "failed", { error: `no applier for ${current.tool}` }), "error");
      throw new Error(`no applier registered for ${current.tool}`);
    }
    try {
      const applied = this.finish(id, "applied", await applier(current.action));
      this.log(applied, "applied");
      return applied;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.log(this.finish(id, "failed", { error: message }), "error");
      throw error;
    }
  }

  private finish(id: number, status: ApprovalStatus, result: unknown): Approval {
    this.db
      .prepare("UPDATE approvals SET status = ?, result_json = ? WHERE id = ?")
      .run(status, JSON.stringify(result ?? null), id);
    return this.require(id);
  }

  private expireStale(): void {
    this.db
      .prepare(
        "UPDATE approvals SET status = 'expired' WHERE status = 'pending' AND expires_at <= ?",
      )
      .run(this.now().toISOString());
  }

  private require(id: number): Approval {
    const approval = this.get(id);
    if (!approval) throw new Error(`approval ${id} not found`);
    return approval;
  }
}
