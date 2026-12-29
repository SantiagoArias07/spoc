import type Database from "better-sqlite3";
import type { Job, JobInput, JobStatus } from "./models";

interface JobDbRow {
  id: number;
  created_at: string;
  status: JobStatus;
  status_changed_at: string;
  fields_json: string;
}

function toJob(row: JobDbRow): Job {
  return {
    ...(JSON.parse(row.fields_json) as JobInput),
    id: row.id,
    status: row.status,
    createdAt: row.created_at,
    statusChangedAt: row.status_changed_at,
  };
}

/** Query parameters that say where a link was shared, not which posting it is. */
const TRACKING_PARAM = /^(utm_\w+|gclid|fbclid|trk|trackingId|refId|lipi|mc_cid|mc_eid)$/i;

/**
 * Identity of a posting's link, for spotting duplicates. Errs on the side of keeping two links
 * apart: saving a job twice is a nuisance, but merging two different jobs would lose one.
 */
export function urlKey(raw: string): string {
  const url = new URL(raw);
  const params = [...url.searchParams].filter(([name]) => !TRACKING_PARAM.test(name)).sort();
  const query = params.length > 0 ? `?${new URLSearchParams(params)}` : "";
  const host = url.host.replace(/^www\./, "");
  return `${host}${url.pathname.replace(/\/+$/, "")}${query}${url.hash}`;
}

/**
 * Saved postings and their status, in ARCO's operational database. Unlike the search index
 * this is not rebuildable from the vault, which only gets a summary (docs/adr/0008).
 */
export class JobStore {
  private readonly now: () => Date;

  constructor(
    private readonly db: Database.Database,
    options: { now?: () => Date } = {},
  ) {
    this.now = options.now ?? (() => new Date());
  }

  /** Save a posting, or return the one already saved with the same link, untouched. */
  add(input: JobInput): { job: Job; created: boolean } {
    const key = input.url === undefined ? null : urlKey(input.url);
    const at = this.now().toISOString();
    const info = this.db
      .prepare(
        `INSERT INTO jobs (created_at, status, status_changed_at, url_key, fields_json)
         VALUES (?, 'guardada', ?, ?, ?)
         ON CONFLICT(url_key) DO NOTHING`,
      )
      .run(at, at, key, JSON.stringify(input));
    if (info.changes > 0) {
      return { job: this.require(Number(info.lastInsertRowid)), created: true };
    }
    const row = this.db.prepare("SELECT * FROM jobs WHERE url_key = ?").get(key) as JobDbRow;
    return { job: toJob(row), created: false };
  }

  get(id: number): Job | undefined {
    const row = this.db.prepare("SELECT * FROM jobs WHERE id = ?").get(id) as JobDbRow | undefined;
    return row ? toJob(row) : undefined;
  }

  /** Like {@link get}, but a missing id is an error the caller can read. */
  require(id: number): Job {
    const job = this.get(id);
    if (!job) throw new Error(`job ${id} not found`);
    return job;
  }

  /** Every saved posting, newest first. */
  list(): Job[] {
    const rows = this.db.prepare("SELECT * FROM jobs ORDER BY id DESC").all() as JobDbRow[];
    return rows.map(toJob);
  }

  /** Move a posting to another status. Repeating the current one keeps its original date. */
  setStatus(id: number, status: JobStatus): { job: Job; previous: JobStatus } {
    const previous = this.require(id).status;
    this.db
      .prepare("UPDATE jobs SET status = ?, status_changed_at = ? WHERE id = ? AND status <> ?")
      .run(status, this.now().toISOString(), id, status);
    return { job: this.require(id), previous };
  }
}
