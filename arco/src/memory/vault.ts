import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, readdir, readFile, realpath, stat, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { promisify } from "node:util";
import { parseNote, serializeNote } from "./frontmatter";
import { gitEnv } from "./git-env";
import { withFileLock } from "./lock";
import { DEFAULT_LAYOUT, type Frontmatter, type Note, type VaultLayout } from "./models";

const exec = promisify(execFile);

/** Stable content fingerprint, used to detect that a note changed since a proposal. */
export const contentHash = (text: string): string =>
  createHash("sha256").update(text).digest("hex");

/** Every ARCO write is attributed to this identity (docs/VAULT.md). */
export const ARCO_AUTHOR = { name: "ARCO", email: "arco@localhost" } as const;

export interface VaultOptions {
  vaultPath: string;
  layout?: VaultLayout;
  /** Called after each commit, e.g. to back the vault up. Must return at once and not throw. */
  onCommit?: () => void;
  /** How long a write waits for another ARCO process to finish its own. */
  lockTimeoutMs?: number;
}

const LOCK_TIMEOUT_MS = 15_000;

export interface CommitResult {
  /** False when the write produced no change (nothing to commit). */
  committed: boolean;
  /** HEAD commit sha after the operation. */
  commit: string;
  paths: string[];
}

const toPosix = (p: string): string => p.replaceAll("\\", "/");

/**
 * Read/write access to the Markdown vault. Every write is one git commit authored
 * by ARCO, so the whole history is revertible. Writes happen one at a time: a queue orders
 * those of this process, and a lock in `.git` those of every ARCO process on this machine.
 */
export class Vault {
  readonly vaultPath: string;
  readonly layout: VaultLayout;
  private readonly onCommit: (() => void) | undefined;
  private writeChain: Promise<unknown> = Promise.resolve();
  private readonly lockTimeoutMs: number;
  private gitDir: string | undefined;

  constructor(options: VaultOptions) {
    this.vaultPath = resolve(options.vaultPath);
    this.layout = options.layout ?? DEFAULT_LAYOUT;
    this.onCommit = options.onCommit;
    this.lockTimeoutMs = options.lockTimeoutMs ?? LOCK_TIMEOUT_MS;
  }

  /**
   * Resolve a vault-relative path to an absolute one, refusing to escape the vault or to enter
   * `.git`: its config decides where the vault is pushed, and its hooks run on every commit.
   */
  resolve(relPath: string): string {
    const abs = resolve(this.vaultPath, relPath);
    const rel = relative(this.vaultPath, abs);
    if (rel === "" || rel.startsWith("..") || isAbsolute(rel)) {
      throw new Error(`path escapes the vault: ${relPath}`);
    }
    if (rel.split(/[\\/]/).some((part) => part.toLowerCase() === ".git")) {
      throw new Error(`path is inside .git: ${relPath}`);
    }
    return abs;
  }

  async exists(relPath: string): Promise<boolean> {
    try {
      await stat(this.resolve(relPath));
      return true;
    } catch {
      return false;
    }
  }

  async readRaw(relPath: string): Promise<string> {
    return readFile(this.resolve(relPath), "utf8");
  }

  /** Read and parse a note. Throws if the file is missing or its frontmatter is invalid. */
  async read(relPath: string): Promise<Note> {
    return parseNote(await this.readRaw(relPath), toPosix(relPath));
  }

  /** All `.md` files in the vault as sorted vault-relative POSIX paths, skipping `.git`. */
  async listMarkdownFiles(): Promise<string[]> {
    const found: string[] = [];
    const walk = async (relDir: string): Promise<void> => {
      const abs = relDir ? join(this.vaultPath, relDir) : this.vaultPath;
      const entries = await readdir(abs, { withFileTypes: true }).catch(() => []);
      for (const entry of entries) {
        if (entry.name === ".git") continue;
        const rel = relDir ? `${relDir}/${entry.name}` : entry.name;
        if (entry.isDirectory()) await walk(rel);
        else if (entry.isFile() && entry.name.endsWith(".md")) found.push(rel);
      }
    };
    await walk("");
    return found.sort();
  }

  /** Write raw markdown to a path and commit it. */
  async writeRaw(relPath: string, content: string, message: string): Promise<CommitResult> {
    return this.update(relPath, () => content, message);
  }

  /**
   * Read a file, change it and commit it as a single step: no other ARCO write, from this process
   * or another, can land in between. `edit` gets the current text (null if there is no file
   * yet) and returns the new one, or throws to leave everything as it was. It must not write
   * to the vault itself: that write would wait for this one to finish.
   */
  async update(
    relPath: string,
    edit: (current: string | null) => string | Promise<string>,
    message: string,
  ): Promise<CommitResult> {
    return this.enqueue(async () => {
      const abs = this.resolve(relPath);
      const gitDir = await this.ownGitDir(); // refuse before writing if it isn't its own git root
      return withFileLock(join(gitDir, "arco-lock.db"), this.lockTimeoutMs, async () => {
        const current = (await this.exists(relPath)) ? await readFile(abs, "utf8") : null;
        const content = await edit(current);
        await mkdir(dirname(abs), { recursive: true });
        await writeFile(abs, content, "utf8");
        return this.commitPath(toPosix(relPath), message);
      });
    });
  }

  /** Serialize a note (frontmatter + body) to a path and commit it. */
  async writeNote(
    relPath: string,
    frontmatter: Frontmatter,
    body: string,
    message: string,
  ): Promise<CommitResult> {
    return this.writeRaw(relPath, serializeNote(frontmatter, body), message);
  }

  /**
   * The vault's `.git` folder. Throws unless the vault is the ROOT of its own git repo:
   * otherwise a vault that sits inside another repo (e.g. a fixtures folder inside this one)
   * would get its writes committed into that parent repo. Checked once per instance.
   */
  private async ownGitDir(): Promise<string> {
    if (this.gitDir) return this.gitDir;
    const args = ["rev-parse", "--show-toplevel", "--absolute-git-dir"];
    const [top = "", gitDir = ""] = (await this.git(args).catch(() => "")).trim().split("\n");
    const vaultReal = await realpath(this.vaultPath).catch(() => this.vaultPath);
    const topReal = top ? await realpath(top).catch(() => top) : "";
    if (topReal !== vaultReal || gitDir === "") {
      throw new Error(`vault is not its own git repository root: ${this.vaultPath}`);
    }
    this.gitDir = gitDir;
    return gitDir;
  }

  private async commitPath(relPath: string, message: string): Promise<CommitResult> {
    await this.git(["add", "--", relPath]);
    const status = await this.git(["status", "--porcelain", "--", relPath]);
    if (status.trim() === "") {
      return { committed: false, commit: await this.head(), paths: [relPath] };
    }
    await this.git(["commit", "-m", message, "--", relPath]);
    const commit = await this.head();
    this.onCommit?.();
    return { committed: true, commit, paths: [relPath] };
  }

  private head(): Promise<string> {
    return this.git(["rev-parse", "HEAD"]).then((s) => s.trim());
  }

  private async git(args: string[]): Promise<string> {
    const { stdout } = await exec("git", args, {
      cwd: this.vaultPath,
      encoding: "utf8",
      maxBuffer: 16 * 1024 * 1024,
      // Author and committer, so commits work even without a global git identity.
      env: gitEnv({
        GIT_AUTHOR_NAME: ARCO_AUTHOR.name,
        GIT_AUTHOR_EMAIL: ARCO_AUTHOR.email,
        GIT_COMMITTER_NAME: ARCO_AUTHOR.name,
        GIT_COMMITTER_EMAIL: ARCO_AUTHOR.email,
      }),
    });
    return stdout;
  }

  /** Run writes one at a time so git never sees interleaved operations. */
  private enqueue<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.writeChain.then(() => fn());
    this.writeChain = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }
}
