import { constants } from "node:fs";
import { access, stat } from "node:fs/promises";
import { join } from "node:path";
import Database from "better-sqlite3";
import { type Config, loadConfig } from "./core/config";
import { splitFrontmatter } from "./memory/frontmatter";
import { isIndexablePath } from "./memory/index";
import { Frontmatter } from "./memory/models";
import { Vault } from "./memory/vault";

type Status = "ok" | "warn" | "fail";

interface Check {
  name: string;
  status: Status;
  detail: string;
}

/** Folders a well-formed vault has (see docs/VAULT.md). */
const EXPECTED_VAULT_DIRS = [
  "00-inbox",
  "perfil",
  "proyectos",
  "areas",
  "personas",
  "diario",
  "decisiones",
  "recursos",
  "sistema",
];

async function isDirectory(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isDirectory();
  } catch {
    return false;
  }
}

async function isWritable(path: string): Promise<boolean> {
  try {
    await access(path, constants.W_OK);
    return true;
  } catch {
    return false;
  }
}

/**
 * Inspect config, vault and data directory. Prints one line per check and
 * returns a process exit code: 0 when everything is OK or only warnings,
 * 1 when any check fails (bad config or an unwritable data directory).
 */
export async function runDoctor(env: NodeJS.ProcessEnv = process.env): Promise<number> {
  const checks: Check[] = [];

  let config: Config;
  try {
    config = loadConfig({ env });
    checks.push({
      name: "config",
      status: "ok",
      detail: `tz=${config.timezone} readOnly=${config.readOnly}`,
    });
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    report([{ name: "config", status: "fail", detail }]);
    return 1;
  }

  const vaultExists = await isDirectory(config.vaultPath);
  checks.push(
    vaultExists
      ? { name: "vault", status: "ok", detail: config.vaultPath }
      : {
          name: "vault",
          status: "warn",
          detail: `does not exist: ${config.vaultPath} (create it per docs/VAULT.md)`,
        },
  );

  if (vaultExists) {
    const missing: string[] = [];
    for (const dir of EXPECTED_VAULT_DIRS) {
      if (!(await isDirectory(join(config.vaultPath, dir)))) {
        missing.push(dir);
      }
    }
    checks.push(
      missing.length === 0
        ? { name: "vault structure", status: "ok", detail: `${EXPECTED_VAULT_DIRS.length} folders` }
        : { name: "vault structure", status: "warn", detail: `missing: ${missing.join(", ")}` },
    );

    const isGitRepo = await isDirectory(join(config.vaultPath, ".git"));
    checks.push(
      isGitRepo
        ? { name: "vault git", status: "ok", detail: "git repository" }
        : { name: "vault git", status: "warn", detail: "not a git repository (run git init)" },
    );

    const invalid = await invalidFrontmatter(config.vaultPath);
    checks.push(
      invalid.length === 0
        ? { name: "frontmatter", status: "ok", detail: "all notes valid" }
        : { name: "frontmatter", status: "warn", detail: `invalid: ${formatList(invalid)}` },
    );
  }

  checks.push(
    fts5Available()
      ? { name: "fts5", status: "ok", detail: "sqlite has FTS5" }
      : { name: "fts5", status: "warn", detail: "sqlite built without FTS5" },
  );

  if (await isDirectory(config.dataDir)) {
    checks.push(
      (await isWritable(config.dataDir))
        ? { name: "data dir", status: "ok", detail: config.dataDir }
        : { name: "data dir", status: "fail", detail: `not writable: ${config.dataDir}` },
    );
  } else {
    checks.push({
      name: "data dir",
      status: "warn",
      detail: `does not exist yet: ${config.dataDir} (created on first run)`,
    });
  }

  return report(checks);
}

function report(checks: Check[]): number {
  const symbol: Record<Status, string> = { ok: "✓", warn: "!", fail: "✗" };
  for (const check of checks) {
    console.log(`${symbol[check.status]} ${check.name}: ${check.detail}`);
  }
  const failed = checks.some((check) => check.status === "fail");
  console.log(failed ? "\ndoctor: FAIL" : "\ndoctor: OK");
  return failed ? 1 : 0;
}

interface InvalidNote {
  path: string;
  detail: string;
}

/** Notes whose frontmatter is present but invalid, each with the first failing field.
 * Files without frontmatter (e.g. folder READMEs) and templates are not notes and are skipped. */
async function invalidFrontmatter(vaultPath: string): Promise<InvalidNote[]> {
  const vault = new Vault({ vaultPath });
  const invalid: InvalidNote[] = [];
  for (const rel of await vault.listMarkdownFiles()) {
    if (!isIndexablePath(rel)) continue;
    try {
      const { data } = splitFrontmatter(await vault.readRaw(rel));
      if (data === null) continue;
      const result = Frontmatter.safeParse(data);
      if (!result.success) {
        const issue = result.error.issues[0];
        const field = issue?.path.join(".") || "(root)";
        invalid.push({ path: rel, detail: `${field}: ${issue?.message ?? "invalid"}` });
      }
    } catch (error) {
      invalid.push({ path: rel, detail: error instanceof Error ? error.message : "invalid" });
    }
  }
  return invalid;
}

function formatList(notes: InvalidNote[]): string {
  const render = (note: InvalidNote): string => `${note.path} (${note.detail})`;
  const head = notes.slice(0, 5).map(render).join(", ");
  return notes.length > 5 ? `${head} (+${notes.length - 5} more)` : head;
}

/** better-sqlite3 bundles SQLite with FTS5, but fail loud if a custom build dropped it. */
function fts5Available(): boolean {
  try {
    const db = new Database(":memory:");
    const options = db.prepare("PRAGMA compile_options").all() as { compile_options: string }[];
    db.close();
    return options.some((row) => row.compile_options.includes("ENABLE_FTS5"));
  } catch {
    return false;
  }
}
