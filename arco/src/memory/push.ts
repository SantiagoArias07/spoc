import { spawn } from "node:child_process";

/** Name under which each push attempt appears in the event log. It is not a callable tool. */
export const PUSH_EVENT = "vault_push";

const DEFAULT_TIMEOUT_MS = 30_000;
const KILL_GRACE_MS = 2_000;
const MAX_OUTPUT_CHARS = 8_000;

/** What happened with one push attempt. `error` never contains credentials. */
export interface PushReport {
  ok: boolean;
  remote: string | null;
  branch: string;
  commit: string;
  error?: string;
  durationMs: number;
}

export type PushStatus =
  | { kind: "no_remote" }
  | { kind: "no_upstream"; branch: string }
  /** `urls` are the push URLs without credentials; `ahead` counts commits not pushed yet. */
  | { kind: "tracking"; branch: string; urls: string[]; ahead: number };

export interface VaultPusherOptions {
  vaultPath: string;
  /** Called once per attempt. A vault with no remote makes no attempt. */
  onResult: (report: PushReport) => void;
  timeoutMs?: number;
}

/**
 * Backs the vault up to its own git remote, in the background. A write only asks for a push
 * (`request`) and moves on, so a slow or missing network never delays or breaks a note. One
 * push runs at a time and requests made meanwhile collapse into a single follow-up; since a
 * push sends everything pending, the next one also repairs an earlier failure.
 *
 * It sends the current branch to its configured upstream and nothing else: it never forces,
 * pulls or merges (docs/adr/0009).
 */
export class VaultPusher {
  private readonly vaultPath: string;
  private readonly onResult: (report: PushReport) => void;
  private readonly timeoutMs: number;
  private running: Promise<void> | null = null;
  private again = false;

  constructor(options: VaultPusherOptions) {
    this.vaultPath = options.vaultPath;
    this.onResult = options.onResult;
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  }

  /** Ask for a push. Returns immediately and never throws. */
  request(): void {
    if (this.running) {
      this.again = true;
      return;
    }
    this.running = this.loop();
  }

  /** Wait until no push is running or queued, e.g. before the process closes its database. */
  async flush(): Promise<void> {
    while (this.running) await this.running;
  }

  private async loop(): Promise<void> {
    try {
      do {
        this.again = false;
        await this.pushOnce();
      } while (this.again);
    } catch (error) {
      process.stderr.write(`arco: vault push could not be reported: ${String(error)}\n`);
    } finally {
      this.running = null;
    }
  }

  private async pushOnce(): Promise<void> {
    const startedAt = Date.now();
    const target = await readTarget(this.vaultPath);
    if (target.kind === "no_remote") return;

    const commit = (await runGit(this.vaultPath, ["rev-parse", "HEAD"])).stdout.trim();
    const base = { branch: target.branch, commit };
    if (target.kind === "no_upstream") {
      this.onResult({
        ...base,
        ok: false,
        remote: null,
        error: `branch ${target.branch} has no upstream; run: git push -u origin ${target.branch}`,
        durationMs: Date.now() - startedAt,
      });
      return;
    }

    // An explicit refspec without "+": this branch only, and never a forced update, whatever
    // remote.<name>.push or push.default say.
    const args = ["push", "--quiet", target.remote, `${commit}:${target.ref}`];
    const result = await runGit(this.vaultPath, args, this.timeoutMs);
    this.onResult({
      ...base,
      ok: result.ok,
      remote: target.remote,
      ...(result.ok ? {} : { error: describeFailure(result, this.timeoutMs) }),
      durationMs: Date.now() - startedAt,
    });
  }
}

/** Where the vault pushes to and how far behind that copy is. Local only: no network. */
export async function pushStatus(vaultPath: string): Promise<PushStatus> {
  const target = await readTarget(vaultPath);
  if (target.kind !== "tracking") return target;

  const urls = await runGit(vaultPath, ["remote", "get-url", "--push", "--all", target.remote]);
  const pending = await runGit(vaultPath, ["rev-list", "--count", "@{upstream}..HEAD"]);
  // Without a remote-tracking ref nothing is known to be pushed, so every commit counts.
  const ahead = pending.ok ? pending : await runGit(vaultPath, ["rev-list", "--count", "HEAD"]);
  return {
    kind: "tracking",
    branch: target.branch,
    urls: urls.stdout.trim().split("\n").map(redactCredentials),
    ahead: Number(ahead.stdout.trim()),
  };
}

/** Remove `user:password@` from any URL in a text, so tokens never reach the log. */
export function redactCredentials(text: string): string {
  return text.replace(/(\w+:\/\/)[^\s/]+@/g, "$1***@");
}

type Target =
  | { kind: "no_remote" }
  | { kind: "no_upstream"; branch: string }
  | { kind: "tracking"; branch: string; remote: string; ref: string };

/** The current branch and its configured upstream. Never guesses a destination. */
async function readTarget(vaultPath: string): Promise<Target> {
  const remotes = await runGit(vaultPath, ["remote"]);
  if (remotes.stdout.trim() === "") return { kind: "no_remote" };

  const head = (await runGit(vaultPath, ["symbolic-ref", "--quiet", "HEAD"])).stdout.trim();
  if (head === "") return { kind: "no_upstream", branch: "(detached HEAD)" };
  const branch = head.replace(/^refs\/heads\//, "");

  const format = "--format=%(upstream:remotename) %(upstream:remoteref)";
  const upstream = await runGit(vaultPath, ["for-each-ref", format, head]);
  const [remote, ref] = upstream.stdout.trim().split(" ");
  // "." means the upstream is another local branch, which is not a backup.
  if (!remote || !ref || remote === ".") return { kind: "no_upstream", branch };
  return { kind: "tracking", branch, remote, ref };
}

interface GitResult {
  ok: boolean;
  stdout: string;
  stderr: string;
  timedOut: boolean;
}

function describeFailure(result: GitResult, timeoutMs: number): string {
  if (result.timedOut) return `timed out after ${timeoutMs / 1000}s`;
  const lines = result.stderr
    .split("\n")
    .map((line) => line.replace(/\p{Cc}+/gu, " ").trim())
    .filter((line) => line !== "" && !line.startsWith("hint:") && !line.startsWith("To "));
  return redactCredentials(lines.join(" | ")) || "git push failed without a message";
}

/**
 * Run git in the background, with every way of asking the user something turned off: nobody
 * is there to answer, so a credential prompt would hang. `detached` gives git its own process
 * group and no terminal, so a timeout also stops the network helpers it spawned.
 */
function runGit(cwd: string, args: string[], timeoutMs = DEFAULT_TIMEOUT_MS): Promise<GitResult> {
  return new Promise((resolve) => {
    const child = spawn("git", args, {
      cwd,
      detached: true,
      stdio: ["ignore", "pipe", "pipe"],
      env: {
        ...process.env,
        LC_ALL: "C",
        GIT_TERMINAL_PROMPT: "0",
        GCM_INTERACTIVE: "0",
        SSH_ASKPASS_REQUIRE: "never",
      },
    });

    const output = { stdout: "", stderr: "" };
    for (const stream of ["stdout", "stderr"] as const) {
      child[stream].setEncoding("utf8").on("data", (chunk: string) => {
        output[stream] = (output[stream] + chunk).slice(0, MAX_OUTPUT_CHARS);
      });
    }

    const signalGroup = (signal: NodeJS.Signals): void => {
      if (child.pid === undefined) return;
      try {
        process.kill(-child.pid, signal);
      } catch {
        // The group already exited.
      }
    };
    let timedOut = false;
    let killTimer: NodeJS.Timeout | undefined;
    const timer = setTimeout(() => {
      timedOut = true;
      signalGroup("SIGTERM"); // lets git remove its lock files
      killTimer = setTimeout(() => signalGroup("SIGKILL"), KILL_GRACE_MS);
    }, timeoutMs);

    const finish = (ok: boolean, spawnError?: Error): void => {
      clearTimeout(timer);
      clearTimeout(killTimer);
      resolve({ ok, timedOut, ...output, ...(spawnError ? { stderr: spawnError.message } : {}) });
    };
    child.on("error", (error) => finish(false, error)); // e.g. git is not installed
    child.on("close", (code) => finish(code === 0));
  });
}
