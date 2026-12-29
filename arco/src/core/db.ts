import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import Database from "better-sqlite3";

// Durable operational state: the event log, pending approvals and saved jobs. Unlike the
// FTS index, this is NOT rebuildable from the vault, so it lives in its own file.
const SCHEMA = `
CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ts TEXT NOT NULL,
  caller TEXT NOT NULL,
  tool TEXT NOT NULL,
  tier TEXT NOT NULL,
  args_summary TEXT NOT NULL,
  outcome TEXT NOT NULL,
  approval_id INTEGER,
  result_summary TEXT,
  duration_ms INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_events_ts ON events(ts);
CREATE INDEX IF NOT EXISTS idx_events_tool ON events(tool);

CREATE TABLE IF NOT EXISTS approvals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  status TEXT NOT NULL,
  tool TEXT NOT NULL,
  tier TEXT NOT NULL,
  caller TEXT NOT NULL,
  action_json TEXT NOT NULL,
  summary TEXT NOT NULL,
  decided_at TEXT,
  result_json TEXT
);
CREATE INDEX IF NOT EXISTS idx_approvals_status ON approvals(status);

CREATE TABLE IF NOT EXISTS jobs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at TEXT NOT NULL,
  status TEXT NOT NULL,
  status_changed_at TEXT NOT NULL,
  url_key TEXT UNIQUE,
  fields_json TEXT NOT NULL
);
`;

/** Open (creating if needed) ARCO's operational database in `dataDir`. */
export function openOperationalDb(options: {
  dataDir: string;
  dbFile?: string;
}): Database.Database {
  const dbPath = options.dbFile ?? join(options.dataDir, "arco.db");
  mkdirSync(dirname(dbPath), { recursive: true });
  const db = new Database(dbPath);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  db.pragma("busy_timeout = 5000");
  db.exec(SCHEMA);
  return db;
}
