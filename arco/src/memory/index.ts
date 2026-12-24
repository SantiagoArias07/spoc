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
}

export interface IndexStats {
  /** Valid notes written to the search index. */
  indexed: number;
  /** Markdown files with no frontmatter (folder READMEs etc.) — tracked but not searchable. */
  skipped: number;
  /** Files whose frontmatter failed validation — tracked but not searchable. */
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

/** All string / string[] frontmatter values joined, so searches hit metadata too (aliases etc.). */
function frontmatterText(fm: Record<string, unknown>): string {
  const parts: string[] = [];
  for (const value of Object.values(fm)) {
    if (typeof value === "string") parts.push(value);
    else if (Array.isArray(value)) {
      for (const item of value) if (typeof item === "string") parts.push(item);
    }
  }
  return parts.join(" ");
}

/** Turn a free-text query into a safe FTS5 MATCH expression (quoted tokens, implicit AND). */
function toMatchQuery(query: string): string | null {
  const tokens = query.toLowerCase().match(/[\p{L}\p{N}]+/gu);
  if (!tokens || tokens.length === 0) return null;
  return tokens.map((token) => `"${token}"`).join(" ");
}

interface FileRow {
  mtime: number;
  size: number;
  hash: string;
  type: string | null;
  status: string | null;
  title: string | null;
  updated: string | null;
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
    this.db.exec(SCHEMA);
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

  /** Index or refresh a single path after a write. No-op for non-indexable paths. */
  async indexOne(relPath: string): Promise<void> {
    if (!isIndexablePath(relPath, this.vault.layout)) return;
    await this.indexPath(relPath, emptyStats());
  }

  /** Full-text search over indexed notes, best matches first. */
  search(query: string, limit = 10): SearchHit[] {
    const match = toMatchQuery(query);
    if (match === null) return [];
    return this.db
      .prepare(
        `SELECT path, title, snippet(notes_fts, 3, '[', ']', '…', 12) AS snippet
         FROM notes_fts
         WHERE notes_fts MATCH ?
         ORDER BY bm25(notes_fts, 0.0, 10.0, 5.0, 1.0)
         LIMIT ?`,
      )
      .all(match, limit) as SearchHit[];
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
      now,
    };

    // Drop any prior FTS row; it is re-added below only for valid notes.
    this.db.prepare("DELETE FROM notes_fts WHERE path = ?").run(rel);

    const { data, body } = splitFrontmatter(raw);
    if (data === null) {
      this.upsertFile(rel, base);
      stats.skipped += 1;
      return;
    }
    const parsed = Frontmatter.safeParse(data);
    if (!parsed.success) {
      this.upsertFile(rel, base);
      stats.invalid += 1;
      return;
    }

    const fm = parsed.data;
    const title = firstHeading(body) ?? basename(rel, ".md");
    this.upsertFile(rel, {
      ...base,
      type: fm.type,
      status: fm.status ?? null,
      title,
      updated: fm.updated ?? null,
    });
    this.db
      .prepare("INSERT INTO notes_fts (path, title, tags, body) VALUES (?, ?, ?, ?)")
      .run(rel, title, frontmatterText(fm), body);
    stats.indexed += 1;
  }

  private upsertFile(path: string, row: FileRow): void {
    this.db
      .prepare(
        `INSERT INTO files (path, mtime_ms, size, hash, type, status, title, updated, indexed_at)
         VALUES (@path, @mtime, @size, @hash, @type, @status, @title, @updated, @now)
         ON CONFLICT(path) DO UPDATE SET
           mtime_ms = @mtime, size = @size, hash = @hash, type = @type,
           status = @status, title = @title, updated = @updated, indexed_at = @now`,
      )
      .run({ path, ...row });
  }

  private removePath(path: string): void {
    this.db.prepare("DELETE FROM files WHERE path = ?").run(path);
    this.db.prepare("DELETE FROM notes_fts WHERE path = ?").run(path);
  }
}
