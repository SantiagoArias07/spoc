import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Vault } from "../src/memory/vault";

const here = dirname(fileURLToPath(import.meta.url));
const fixtureVault = join(here, "fixtures", "vault");

const SEED_ENV = {
  ...process.env,
  GIT_AUTHOR_NAME: "seed",
  GIT_AUTHOR_EMAIL: "seed@example.com",
  GIT_COMMITTER_NAME: "seed",
  GIT_COMMITTER_EMAIL: "seed@example.com",
};

/** A temp clone of the fixture vault, initialized as a git repo with one seed commit. */
function setupVault(): string {
  const vault = join(mkdtempSync(join(tmpdir(), "arco-vault-")), "vault");
  cpSync(fixtureVault, vault, { recursive: true });
  execFileSync("git", ["init", "-q"], { cwd: vault });
  execFileSync("git", ["add", "-A"], { cwd: vault });
  execFileSync("git", ["commit", "-qm", "seed"], { cwd: vault, env: SEED_ENV });
  return vault;
}

const git = (vault: string, args: string[]): string =>
  execFileSync("git", args, { cwd: vault, encoding: "utf8" }).trim();
const commitCount = (vault: string): number => Number(git(vault, ["rev-list", "--count", "HEAD"]));

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("Vault", () => {
  it("commits to the vault even when git variables point to another repo", async () => {
    const vault = setupVault();
    const other = setupVault();
    vi.stubEnv("GIT_DIR", join(other, ".git")); // git sets it for hooks and aliases
    await new Vault({ vaultPath: vault }).writeRaw("00-inbox/a.md", "a\n", "write a");
    vi.unstubAllEnvs();
    expect(git(vault, ["log", "-1", "--format=%s"])).toBe("write a");
    expect(git(other, ["log", "-1", "--format=%s"])).toBe("seed");
  });

  it("reads and parses a note", async () => {
    const v = new Vault({ vaultPath: setupVault() });
    const note = await v.read("perfil/metas.md");
    expect(note.frontmatter.type).toBe("goal");
    expect(note.body).toContain("Este semestre");
  });

  it("writes a new note as one ARCO-authored commit", async () => {
    const vault = setupVault();
    const v = new Vault({ vaultPath: vault });
    const before = commitCount(vault);

    const res = await v.writeNote(
      "00-inbox/nota.md",
      { type: "note", created: "2026-12-24" },
      "# Hola\n",
      "capture: nota",
    );

    expect(res.committed).toBe(true);
    expect(existsSync(join(vault, "00-inbox", "nota.md"))).toBe(true);
    expect(commitCount(vault)).toBe(before + 1);
    expect(git(vault, ["log", "-1", "--format=%an <%ae>"])).toBe("ARCO <arco@localhost>");
    expect(git(vault, ["log", "-1", "--format=%s"])).toBe("capture: nota");

    const back = await v.read("00-inbox/nota.md");
    expect(back.frontmatter.type).toBe("note");
  });

  it("does not create a commit when content is unchanged", async () => {
    const vault = setupVault();
    const v = new Vault({ vaultPath: vault });
    await v.writeRaw("00-inbox/x.md", "same\n", "first");
    const count = commitCount(vault);

    const res = await v.writeRaw("00-inbox/x.md", "same\n", "second");
    expect(res.committed).toBe(false);
    expect(commitCount(vault)).toBe(count);
  });

  it("refuses to write when the vault is not its own git repo root", async () => {
    // A vault that is a subdirectory of ANOTHER repo (like a fixtures folder inside this repo).
    const parent = join(mkdtempSync(join(tmpdir(), "arco-parent-")), "repo");
    mkdirSync(parent, { recursive: true });
    execFileSync("git", ["init", "-q"], { cwd: parent });
    execFileSync("git", ["commit", "--allow-empty", "-qm", "seed"], { cwd: parent, env: SEED_ENV });
    const vaultDir = join(parent, "subvault");
    mkdirSync(vaultDir);

    const v = new Vault({ vaultPath: vaultDir });
    await expect(v.writeRaw("00-inbox/x.md", "hola\n", "m")).rejects.toThrow(/git repository root/);

    expect(existsSync(join(vaultDir, "00-inbox", "x.md"))).toBe(false); // nothing written
    expect(commitCount(parent)).toBe(1); // nothing committed into the parent repo
  });

  it("refuses to escape the vault", async () => {
    const v = new Vault({ vaultPath: setupVault() });
    await expect(v.readRaw("../secret.txt")).rejects.toThrow(/escapes the vault/);
    await expect(v.writeRaw("../evil.md", "x", "m")).rejects.toThrow(/escapes the vault/);
  });

  it("refuses to touch .git, which decides where the vault is pushed", async () => {
    const vault = setupVault();
    const v = new Vault({ vaultPath: vault });
    const config = readFileSync(join(vault, ".git", "config"), "utf8");
    // macOS disks ignore case, so .GIT is the same folder there.
    for (const path of [".git/config", "areas/../.git/config", ".GIT/config", ".git/hooks/x"]) {
      await expect(v.readRaw(path)).rejects.toThrow(/inside \.git/);
      await expect(v.writeRaw(path, "x", "m")).rejects.toThrow(/inside \.git/);
    }
    expect(readFileSync(join(vault, ".git", "config"), "utf8")).toBe(config);
    await v.writeRaw(".gitignore", "*.tmp\n", "a dotfile is fine");
  });

  it("serializes concurrent writes into separate commits", async () => {
    const vault = setupVault();
    const v = new Vault({ vaultPath: vault });
    const before = commitCount(vault);

    await Promise.all([
      v.writeRaw("00-inbox/a.md", "a\n", "write a"),
      v.writeRaw("00-inbox/b.md", "b\n", "write b"),
      v.writeRaw("00-inbox/c.md", "c\n", "write c"),
    ]);

    expect(commitCount(vault)).toBe(before + 3);
  });

  it("update reads and writes in one step, so parallel edits do not lose each other", async () => {
    const vault = setupVault();
    const v = new Vault({ vaultPath: vault });
    const append = (line: string) =>
      v.update("00-inbox/lista.md", (current) => `${current ?? ""}${line}\n`, `add ${line}`);
    await Promise.all(["a", "b", "c", "d"].map(append));
    expect(await v.readRaw("00-inbox/lista.md")).toBe("a\nb\nc\nd\n");
  });

  it("update writes nothing when the edit refuses, and later writes still work", async () => {
    const vault = setupVault();
    const v = new Vault({ vaultPath: vault });
    const before = commitCount(vault);
    const refuse = v.update(
      "perfil/metas.md",
      () => {
        throw new Error("no quiero");
      },
      "never",
    );
    await expect(refuse).rejects.toThrow("no quiero");
    expect(commitCount(vault)).toBe(before);
    expect((await v.writeRaw("00-inbox/x.md", "x\n", "x")).committed).toBe(true);
  });
});
