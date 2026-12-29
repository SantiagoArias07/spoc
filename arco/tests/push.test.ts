import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, renameSync, writeFileSync } from "node:fs";
import { createServer as createHttpServer } from "node:http";
import { createServer, type Server } from "node:net";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { type PushReport, pushStatus, redactCredentials, VaultPusher } from "../src/memory/push";
import { Vault } from "../src/memory/vault";
import { git, tempVault, tempVaultWithRemote } from "./helpers";

const servers: Server[] = [];
afterEach(() => {
  for (const server of servers.splice(0)) server.close();
  vi.unstubAllEnvs();
});

/** Start a local server that closes itself after the test, and return its port. */
async function listen(server: Server): Promise<number> {
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (address === null || typeof address === "string") throw new Error("no port");
  return address.port;
}

/** A vault wired to a pusher the way context.ts does it, collecting every report. */
function wire(vaultPath: string, timeoutMs?: number) {
  const reports: PushReport[] = [];
  const pusher = new VaultPusher({
    vaultPath,
    timeoutMs,
    onResult: (report) => reports.push(report),
  });
  const vault = new Vault({ vaultPath, onCommit: () => pusher.request() });
  return { vault, pusher, reports };
}

const head = (repo: string, ref = "HEAD"): string => git(repo, "rev-parse", ref);

/** Put a `git` first in the PATH that fails on one subcommand and is the real one otherwise. */
function breakGit(root: string, subcommand: string): void {
  const bin = join(root, "bin");
  const real = execFileSync("sh", ["-c", "command -v git"], { encoding: "utf8" }).trim();
  const script = `#!/bin/sh\n[ "$1" = "${subcommand}" ] && { echo "fatal: broken" >&2; exit 128; }\nexec "${real}" "$@"\n`;
  mkdirSync(bin);
  writeFileSync(join(bin, "git"), script, { mode: 0o755 });
  vi.stubEnv("PATH", `${bin}:${process.env.PATH}`);
}

describe("VaultPusher", () => {
  it("pushes to the upstream after every vault commit", async () => {
    const temp = tempVaultWithRemote();
    const { vault, pusher, reports } = wire(temp.vault);

    await vault.writeRaw("00-inbox/a.md", "a\n", "write a");
    await pusher.flush();

    expect(head(temp.remote, "main")).toBe(head(temp.vault));
    expect(reports).toHaveLength(1);
    expect(reports[0]).toMatchObject({ ok: true, remote: "origin", branch: "main" });
    expect(reports[0]?.commit).toBe(head(temp.vault));
  });

  it("does not push when the write changed nothing", async () => {
    const temp = tempVaultWithRemote();
    const { vault, pusher, reports } = wire(temp.vault);
    await vault.writeRaw("00-inbox/a.md", "a\n", "write a");
    await vault.writeRaw("00-inbox/a.md", "a\n", "same content");
    await pusher.flush();
    expect(reports).toHaveLength(1);
  });

  it("does not make the write wait, and gives up on a remote that never answers", async () => {
    const temp = tempVaultWithRemote();
    // Accepts the connection and then stays silent, like a stalled network.
    const port = await listen(createServer(() => {}));
    git(temp.vault, "remote", "set-url", "origin", `git://127.0.0.1:${port}/vault.git`);
    const { vault, pusher, reports } = wire(temp.vault, 1500);

    await vault.writeRaw("00-inbox/a.md", "a\n", "write a");
    expect(reports).toHaveLength(0); // the write is done; the push is still trying

    await pusher.flush();
    expect(reports).toHaveLength(1);
    expect(reports[0]?.ok).toBe(false);
    expect(reports[0]?.error).toMatch(/timed out/);
    expect(git(temp.vault, "log", "-1", "--format=%s")).toBe("write a"); // commit intact
  });

  it("reports a rejected push and never forces it, even if the repo config says so", async () => {
    const temp = tempVaultWithRemote();
    const other = join(temp.root, "other");
    git(temp.root, "clone", "-q", temp.remote, other);
    writeFileSync(join(other, "elsewhere.md"), "edited elsewhere\n");
    git(other, "add", "-A");
    git(other, "commit", "-qm", "edited elsewhere");
    git(other, "push", "-q");
    const remoteHead = head(temp.remote, "main");
    git(temp.vault, "config", "remote.origin.push", "+refs/heads/*:refs/heads/*");
    const { vault, pusher, reports } = wire(temp.vault);

    await vault.writeRaw("00-inbox/a.md", "a\n", "write a");
    await pusher.flush();

    expect(reports[0]?.ok).toBe(false);
    expect(reports[0]?.error).toMatch(/rejected/);
    expect(head(temp.remote, "main")).toBe(remoteHead); // the other edit survives
    expect(git(temp.vault, "log", "-1", "--format=%s")).toBe("write a"); // so does this one
  });

  it("catches up on the next commit after a failure", async () => {
    const temp = tempVaultWithRemote();
    const away = `${temp.remote}.away`;
    const { vault, pusher, reports } = wire(temp.vault);

    renameSync(temp.remote, away); // "offline"
    await vault.writeRaw("00-inbox/a.md", "a\n", "write a");
    await pusher.flush();
    renameSync(away, temp.remote); // back online
    await vault.writeRaw("00-inbox/b.md", "b\n", "write b");
    await pusher.flush();

    expect(reports.map((report) => report.ok)).toEqual([false, true]);
    expect(head(temp.remote, "main")).toBe(head(temp.vault)); // both commits arrived
  });

  it("collapses a burst of commits into few pushes and still ends up to date", async () => {
    const temp = tempVaultWithRemote();
    const { vault, pusher, reports } = wire(temp.vault);

    await Promise.all(
      ["a", "b", "c", "d", "e"].map((name) =>
        vault.writeRaw(`00-inbox/${name}.md`, `${name}\n`, `write ${name}`),
      ),
    );
    await pusher.flush();

    expect(reports.length).toBeLessThanOrEqual(5);
    expect(reports.every((report) => report.ok)).toBe(true);
    expect(head(temp.remote, "main")).toBe(head(temp.vault));
  });

  it("runs one push at a time: requests during a push become a single follow-up", async () => {
    const temp = tempVaultWithRemote();
    const { pusher, reports } = wire(temp.vault);
    for (let n = 0; n < 5; n++) pusher.request();
    await pusher.flush();
    expect(reports).toHaveLength(2);
  });

  it("pushes only the current branch: no other branch and no tag", async () => {
    const temp = tempVaultWithRemote();
    git(temp.vault, "branch", "borrador-privado");
    git(temp.vault, "tag", "-a", "v1", "-m", "v1");
    git(temp.vault, "config", "push.followTags", "true");
    const { vault, pusher } = wire(temp.vault);
    await vault.writeRaw("00-inbox/a.md", "a\n", "write a");
    await pusher.flush();
    expect(git(temp.remote, "for-each-ref", "--format=%(refname)")).toBe("refs/heads/main");
  });

  it("ignores git settings injected through the environment", async () => {
    const temp = tempVaultWithRemote();
    const elsewhere = join(temp.root, "elsewhere.git");
    git(temp.root, "init", "-q", "--bare", "-b", "main", elsewhere);
    vi.stubEnv("GIT_CONFIG_COUNT", "1");
    vi.stubEnv("GIT_CONFIG_KEY_0", "remote.origin.pushurl");
    vi.stubEnv("GIT_CONFIG_VALUE_0", elsewhere);
    const { vault, pusher } = wire(temp.vault);

    await vault.writeRaw("00-inbox/a.md", "a\n", "write a");
    await pusher.flush();

    expect(git(elsewhere, "for-each-ref")).toBe("");
    expect(head(temp.remote, "main")).toBe(head(temp.vault));
  });

  // `git push origin :main` deletes the branch, so a missing commit must never reach a refspec.
  it.each(["remote", "symbolic-ref", "for-each-ref", "rev-parse"])(
    "never deletes the remote branch, even if git %s fails",
    async (query) => {
      const temp = tempVaultWithRemote();
      git(temp.remote, "symbolic-ref", "HEAD", "refs/heads/other"); // or git itself refuses
      const pushedBefore = head(temp.remote, "main");
      await new Vault({ vaultPath: temp.vault }).writeRaw("00-inbox/a.md", "a\n", "write a");
      breakGit(temp.root, query);

      const { pusher } = wire(temp.vault);
      pusher.request();
      await pusher.flush();

      expect([pushedBefore, head(temp.vault)]).toContain(head(temp.remote, "main"));
    },
  );

  it("never opens a program that asks for a password", async () => {
    const temp = tempVaultWithRemote();
    const port = await listen(
      createHttpServer((_request, response) => {
        response.writeHead(401, { "WWW-Authenticate": "Basic" }).end();
      }),
    );
    git(temp.vault, "remote", "set-url", "origin", `http://127.0.0.1:${port}/vault.git`);
    git(temp.vault, "config", "http.proxy", "");
    git(temp.vault, "config", "credential.helper", "");
    const asked = join(temp.root, "asked");
    const askpass = join(temp.root, "askpass");
    writeFileSync(askpass, `#!/bin/sh\ntouch "${asked}"\n`, { mode: 0o755 });
    vi.stubEnv("GIT_ASKPASS", askpass);
    vi.stubEnv("SSH_ASKPASS", askpass);
    const { pusher, reports } = wire(temp.vault);

    pusher.request();
    await pusher.flush();

    expect(reports[0]?.error).toMatch(/could not read Username/);
    expect(existsSync(asked)).toBe(false);
  });

  it("does not wait for a helper that outlives git", async () => {
    const temp = tempVaultWithRemote();
    const hook = join(temp.vault, ".git", "hooks", "pre-push");
    writeFileSync(hook, "#!/bin/sh\nsleep 6 &\n", { mode: 0o755 }); // keeps git's stderr open
    const { vault, pusher, reports } = wire(temp.vault);
    const startedAt = Date.now();
    await vault.writeRaw("00-inbox/a.md", "a\n", "write a");
    await pusher.flush();
    expect(Date.now() - startedAt).toBeLessThan(4000);
    expect(reports[0]?.ok).toBe(true);
  });

  it("stays quiet when the vault has no remote", async () => {
    const temp = tempVault();
    const { vault, pusher, reports } = wire(temp.vault);
    await vault.writeRaw("00-inbox/a.md", "a\n", "write a");
    await pusher.flush();
    expect(reports).toHaveLength(0);
  });

  it("reports a remote without upstream instead of guessing where to push", async () => {
    const temp = tempVaultWithRemote();
    git(temp.vault, "branch", "--unset-upstream");
    const remoteHead = head(temp.remote, "main");
    const { vault, pusher, reports } = wire(temp.vault);
    await vault.writeRaw("00-inbox/a.md", "a\n", "write a");
    await pusher.flush();
    expect(reports[0]).toMatchObject({ ok: false, branch: "main" });
    expect(reports[0]?.error).toMatch(/no upstream/);
    expect(head(temp.remote, "main")).toBe(remoteHead);
  });

  it.each([
    ["remote", "cannot read the remotes"],
    ["symbolic-ref", "cannot read HEAD"],
    ["for-each-ref", "cannot read branch main"],
  ])("reports what git said when git %s fails", async (query, problem) => {
    const temp = tempVaultWithRemote();
    breakGit(temp.root, query);
    const { pusher, reports } = wire(temp.vault);
    pusher.request();
    await pusher.flush();
    expect(reports).toHaveLength(1);
    expect(reports[0]).toMatchObject({ ok: false, error: `${problem}: fatal: broken` });
  });

  it("reports a detached HEAD without suggesting a command that cannot work", async () => {
    const temp = tempVaultWithRemote();
    git(temp.vault, "switch", "-q", "--detach");
    const { vault, pusher, reports } = wire(temp.vault);
    await vault.writeRaw("00-inbox/a.md", "a\n", "write a");
    await pusher.flush();
    expect(reports[0]?.ok).toBe(false);
    expect(reports[0]?.error).toMatch(/not on a branch.*git switch/);
    expect(await pushStatus(temp.vault)).toEqual({ kind: "blocked", problem: reports[0]?.error });
  });

  it("never reports credentials from the remote URL", async () => {
    const temp = tempVaultWithRemote();
    const url = "http://someone:s3cr3t-t0ken@127.0.0.1:1/vault.git"; // nothing listens on port 1
    git(temp.vault, "remote", "set-url", "origin", url);
    const { vault, pusher, reports } = wire(temp.vault);
    await vault.writeRaw("00-inbox/a.md", "a\n", "write a");
    await pusher.flush();
    expect(reports[0]?.ok).toBe(false);
    expect(JSON.stringify(reports)).not.toContain("s3cr3t-t0ken");
  });
});

describe("redactCredentials", () => {
  it("drops user and password from URLs and leaves the rest alone", () => {
    expect(redactCredentials("fatal: 'https://me:tok@en@github.com/me/v.git' failed")).toBe(
      "fatal: 'https://***@github.com/me/v.git' failed",
    );
    expect(redactCredentials("https://me:to/k@en@github.com/me/v.git")).toBe(
      "https://***@github.com/me/v.git",
    );
    expect(redactCredentials("'https://example.com/v.git?private_token=tok/': Failed")).toBe(
      "'https://example.com/v.git?*** Failed",
    );
    expect(redactCredentials("https://github.com/me/v.git")).toBe("https://github.com/me/v.git");
    expect(redactCredentials("git@github.com:me/v.git")).toBe("git@github.com:me/v.git");
  });
});

describe("pushStatus", () => {
  it("does not say up to date when git cannot count the commits", async () => {
    const temp = tempVaultWithRemote();
    breakGit(temp.root, "rev-list");
    expect(await pushStatus(temp.vault)).toEqual({
      kind: "blocked",
      problem: "cannot count the commits left to push: fatal: broken",
    });
  });

  it("says where the vault goes and how many commits are waiting", async () => {
    const temp = tempVaultWithRemote();
    expect(await pushStatus(temp.vault)).toEqual({
      kind: "tracking",
      branch: "main",
      urls: [temp.remote],
      ahead: 0,
    });
    await new Vault({ vaultPath: temp.vault }).writeRaw("00-inbox/a.md", "a\n", "write a");
    expect(await pushStatus(temp.vault)).toMatchObject({ kind: "tracking", ahead: 1 });
  });

  it("tells a missing remote from a missing upstream", async () => {
    expect(await pushStatus(tempVault().vault)).toEqual({ kind: "no_remote" });
    const temp = tempVaultWithRemote();
    git(temp.vault, "branch", "--unset-upstream");
    expect(await pushStatus(temp.vault)).toEqual({
      kind: "blocked",
      problem: "branch main has no upstream; run: git push -u origin main",
    });
  });

  it("redacts credentials in the URL it shows", async () => {
    const temp = tempVaultWithRemote();
    git(temp.vault, "remote", "set-url", "origin", "https://me:tok@example.com/v.git");
    expect(await pushStatus(temp.vault)).toMatchObject({ urls: ["https://***@example.com/v.git"] });
  });
});
