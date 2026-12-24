import { createHash } from "node:crypto";
import { mkdirSync } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import Database from "better-sqlite3";
import { splitFrontmatter } from "./frontmatter";
import { DEFAULT_LAYOUT, Frontmatter, type VaultLayout } from "./models";
import type { Vault } from "./vault";

export interface SearchHit {
  path: string;
  title: string;
  snippet: string;
  /** False when the note's frontmatter is invalid (still searchable, but flagged). */
  valid: boolean;
}

export interface IndexStats {
  /** Valid notes written to the search index. */
  indexed: number;
  /** Markdown files with no frontmatter (folder READMEs etc.) — tracked but not searchable. */
  skipped: number;
  /** Notes with invalid frontmatter — indexed by text but flagged invalid, never dropped. */
  invalid: number;
  /** Files dropped from the index because they vanished or became non-indexable. */
  removed: number;
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS files (
  path TEXT PRIMARY KEY,
  mtime_ms INTEGER NOT NULL,
  size INTEGER NOT NULL,
  hash TEXT NOT NULL,
  type TEXT,
  status TEXT,
  title TEXT,
  updated TEXT,
  valid INTEGER NOT NULL DEFAULT 1,
  indexed_at TEXT NOT NULL
);
CREATE VIRTUAL TABLE IF NOT EXISTS notes_fts USING fts5(
  path UNINDEXED,
  title,
  tags,
  body,
  tokenize = 'unicode61 remove_diacritics 2'
);
`;

// Bump when the index schema changes; an index.db with a different version is dropped
// and rebuilt on open, rather than failing with "no such column".
const SCHEMA_VERSION = 1;

/** Whether a vault-relative path should be indexed. Templates are molds, not memory. */
export function isIndexablePath(relPath: string, layout: VaultLayout = DEFAULT_LAYOUT): boolean {
  if (!relPath.endsWith(".md")) return false;
  if (relPath.split("/").includes(".git")) return false;
  const templates = `${layout.system}/${layout.templatesSubdir}`;
  if (relPath === templates || relPath.startsWith(`${templates}/`)) return false;
  return true;
}

const sha256 = (text: string): string => createHash("sha256").update(text).digest("hex");

function firstHeading(body: string): string | null {
  const match = body.match(/^#{1,6}\s+(.+?)\s*$/m);
  return match?.[1] ?? null;
}

/** Collect every string in a value, up to a sane nesting depth (guards against pathological YAML). */
function collectStrings(value: unknown, out: string[], depth = 0): void {
  if (depth > 32) return;
  if (typeof value === "string") out.push(value);
  else if (Array.isArray(value)) {
    for (const item of value) collectStrings(item, out, depth + 1);
  } else if (value && typeof value === "object") {
    for (const item of Object.values(value)) collectStrings(item, out, depth + 1);
  }
}

/**
 * All frontmatter text joined so searches hit metadata too — at any depth, so a
 * `skills: [{ name, level, evidence }]` list is searchable, not just flat strings.
 */
function frontmatterText(fm: Record<string, unknown>): string {
  const parts: string[] = [];
  collectStrings(fm, parts);
  return parts.join(" ");
}

/** Turn free text into a safe FTS5 MATCH expression (quoted tokens joined by AND or OR). */
function toMatchQuery(query: string, join: " " | " OR "): string | null {
  const tokens = query.toLowerCase().match(/[\p{L}\p{N}]+/gu);
  if (!tokens || tokens.length === 0) return null;
  return tokens.map((token) => `"${token}"`).join(join);
}

interface FileRow {
  mtime: number;
  size: number;
  hash: string;
  type: string | null;
  status: string | null;
  title: string | null;
  updated: string | null;
  valid: number;
  now: string;
}

const emptyStats = (): IndexStats => ({ indexed: 0, skipped: 0, invalid: 0, removed: 0 });

/**
 * SQLite FTS5 index over the vault. The vault is the source of truth; this index is
 * a cache that can be dropped and rebuilt at any time (see docs/adr/0003).
 */
export class VaultIndex {
  private readonly db: Database.Database;
  private readonly vault: Vault;

  constructor(options: { dataDir: string; vault: Vault; dbFile?: string }) {
    this.vault = options.vault;
    const dbPath = options.dbFile ?? join(options.dataDir, "index.db");
    mkdirSync(dirname(dbPath), { recursive: true });
    this.db = new Database(dbPath);
    this.db.pragma("journal_mode = WAL");
    this.db.pragma("busy_timeout = 5000");
    const version = this.db.pragma("user_version", { simple: true }) as number;
    if (version !== SCHEMA_VERSION) {
      this.db.exec("DROP TABLE IF EXISTS notes_fts; DROP TABLE IF EXISTS files;");
    }
    this.db.exec(SCHEMA);
    this.db.pragma(`user_version = ${SCHEMA_VERSION}`);
  }

  close(): void {
    this.db.close();
  }

  /** Full rebuild: drop everything and index every indexable note from scratch. */
  async rebuild(): Promise<IndexStats> {
    this.db.exec("DROP TABLE IF EXISTS notes_fts; DROP TABLE IF EXISTS files;");
    this.db.exec(SCHEMA);
    const stats = emptyStats();
    for (const rel of await this.indexablePaths()) {
      await this.indexPath(rel, stats);
    }
    return stats;
  }

  /** Incremental sync: only re-index files whose mtime and hash changed; drop vanished files. */
  async syncIncremental(): Promise<IndexStats> {
    const stats = emptyStats();
    const onDisk = await this.indexablePaths();
    const onDiskSet = new Set(onDisk);

    const known = new Map<string, { mtime: number; hash: string }>();
    for (const row of this.db.prepare("SELECT path, mtime_ms AS mtime, hash FROM files").all() as {
      path: string;
      mtime: number;
      hash: string;
    }[]) {
      known.set(row.path, { mtime: row.mtime, hash: row.hash });
    }

    for (const rel of onDisk) {
      const st = await stat(this.vault.resolve(rel));
      const mtime = Math.floor(st.mtimeMs);
      const prev = known.get(rel);
      if (prev && prev.mtime === mtime) continue;
      const raw = await readFile(this.vault.resolve(rel), "utf8");
      if (prev && prev.hash === sha256(raw)) {
        this.db.prepare("UPDATE files SET mtime_ms = ? WHERE path = ?").run(mtime, rel);
        continue;
      }
      this.indexContent(rel, raw, mtime, st.size, stats);
    }

    for (const path of known.keys()) {
      if (!onDiskSet.has(path)) {
        this.removePath(path);
        stats.removed += 1;
      }
    }
    return stats;
  }

  /**
   * Index or refresh a single path after a write. No-op for non-indexable paths. A refresh
   * failure is swallowed (logged to stderr): the write already committed and the vault is the
   * source of truth, so the index — a rebuildable cache — must not turn a saved note into an error.
   */
  async indexOne(relPath: string): Promise<void> {
    if (!isIndexablePath(relPath, this.vault.layout)) return;
    try {
      await this.indexPath(relPath, emptyStats());
    } catch (error) {
      process.stderr.write(`arco: index refresh failed for ${relPath}: ${String(error)}\n`);
    }
  }

  /**
   * Full-text search, best matches first. Requires all words (AND); if that finds nothing,
   * falls back to matching any word (OR) so a natural-language question still returns hits.
   */
  search(query: string, limit = 10): SearchHit[] {
    const all = this.runMatch(toMatchQuery(query, " "), limit);
    return all.length > 0 ? all : this.runMatch(toMatchQuery(query, " OR "), limit);
  }

  private runMatch(match: string | null, limit: number): SearchHit[] {
    if (match === null) return [];
    const rows = this.db
      .prepare(
        `SELECT notes_fts.path AS path, notes_fts.title AS title,
                snippet(notes_fts, 3, '[', ']', '…', 12) AS snippet,
                files.valid AS valid
         FROM notes_fts JOIN files ON files.path = notes_fts.path
         WHERE notes_fts MATCH ?
         ORDER BY bm25(notes_fts, 0.0, 10.0, 5.0, 1.0)
         LIMIT ?`,
      )
      .all(match, limit) as { path: string; title: string; snippet: string; valid: number }[];
    return rows.map((row) => ({
      path: row.path,
      title: row.title,
      snippet: row.snippet,
      valid: Boolean(row.valid),
    }));
  }

  private async indexablePaths(): Promise<string[]> {
    const all = await this.vault.listMarkdownFiles();
    return all.filter((p) => isIndexablePath(p, this.vault.layout));
  }

  private async indexPath(rel: string, stats: IndexStats): Promise<void> {
    const abs = this.vault.resolve(rel);
    const st = await stat(abs);
    const raw = await readFile(abs, "utf8");
    this.indexContent(rel, raw, Math.floor(st.mtimeMs), st.size, stats);
  }

  private indexContent(
    rel: string,
    raw: string,
    mtime: number,
    size: number,
    stats: IndexStats,
  ): void {
    const hash = sha256(raw);
    const now = new Date().toISOString();
    const base: FileRow = {
      mtime,
      size,
      hash,
      type: null,
      status: null,
      title: null,
      updated: null,
      valid: 1,
      now,
    };

    // Drop any prior FTS row; re-added below for every note, valid or not.
    this.db.prepare("DELETE FROM notes_fts WHERE path = ?").run(rel);

    let parts: { data: Record<string, unknown> | null; body: string };
    try {
      parts = splitFrontmatter(raw);
    } catch {
      // Malformed frontmatter: still index the raw text so search keeps it, flagged invalid.
      const title = basename(rel, ".md");
      this.upsertFile(rel, { ...base, valid: 0, title });
      this.indexFts(rel, title, "", raw);
      stats.invalid += 1;
      return;
    }

    const { data, body } = parts;
    if (data === null) {
      this.upsertFile(rel, base); // no frontmatter: not a note, not searchable
      stats.skipped += 1;
      return;
    }

    const title = firstHeading(body) ?? basename(rel, ".md");
    const parsed = Frontmatter.safeParse(data);
    if (!parsed.success) {
      // Invalid frontmatter: index by text and flag invalid so it never vanishes from search.
      this.upsertFile(rel, { ...base, valid: 0, title });
      this.indexFts(rel, title, frontmatterText(data), body);
      stats.invalid += 1;
      return;
    }

    const fm = parsed.data;
    this.upsertFile(rel, {
      ...base,
      type: fm.type,
      status: fm.status ?? null,
      title,
      updated: fm.updated ?? null,
    });
    this.indexFts(rel, title, frontmatterText(fm), body);
    stats.indexed += 1;
  }

  private indexFts(path: string, title: string, tags: string, body: string): void {
    this.db
      .prepare("INSERT INTO notes_fts (path, title, tags, body) VALUES (?, ?, ?, ?)")
      .run(path, title, tags, body);
  }

  private upsertFile(path: string, row: FileRow): void {
    this.db
      .prepare(
        `INSERT INTO files (path, mtime_ms, size, hash, type, status, title, updated, valid, indexed_at)
         VALUES (@path, @mtime, @size, @hash, @type, @status, @title, @updated, @valid, @now)
         ON CONFLICT(path) DO UPDATE SET
           mtime_ms = @mtime, size = @size, hash = @hash, type = @type,
           status = @status, title = @title, updated = @updated, valid = @valid, indexed_at = @now`,
      )
      .run({ path, ...row });
  }

  private removePath(path: string): void {
    this.db.prepare("DELETE FROM files WHERE path = ?").run(path);
    this.db.prepare("DELETE FROM notes_fts WHERE path = ?").run(path);
  }
}
