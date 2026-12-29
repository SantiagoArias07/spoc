import { cpSync, mkdirSync, mkdtempSync, renameSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import { createRuntime } from "../src/context";
import { loadConfig } from "../src/core/config";
import { runDoctor } from "../src/doctor";
import { git, tempVault, tempVaultWithRemote } from "./helpers";

const here = dirname(fileURLToPath(import.meta.url));
const fixtureVault = join(here, "fixtures", "vault");

describe("runDoctor", () => {
  it("passes (exit 0) against a copy of the fixtures vault", async () => {
    const tmp = mkdtempSync(join(tmpdir(), "arco-doctor-"));
    const vault = join(tmp, "vault");
    const data = join(tmp, "data");
    cpSync(fixtureVault, vault, { recursive: true });
    mkdirSync(data);

    const code = await runDoctor({
      ARCO_VAULT_PATH: vault,
      ARCO_DATA_DIR: data,
      ARCO_TIMEZONE: "America/Mexico_City",
      ARCO_READ_ONLY: "false",
    });

    expect(code).toBe(0);
  });

  it("still exits 0 (only warnings) when the vault does not exist", async () => {
    const code = await runDoctor({
      ARCO_VAULT_PATH: join(tmpdir(), "arco-does-not-exist-xyz"),
      ARCO_DATA_DIR: tmpdir(),
    });
    expect(code).toBe(0);
  });

  it("warns (not fails) on a note with invalid frontmatter", async () => {
    const tmp = mkdtempSync(join(tmpdir(), "arco-doctor-"));
    const vault = join(tmp, "vault");
    cpSync(fixtureVault, vault, { recursive: true });
    writeFileSync(join(vault, "perfil", "roto.md"), "---\ntype: not-a-real-type\n---\nbad\n");

    const code = await runDoctor({
      ARCO_VAULT_PATH: vault,
      ARCO_DATA_DIR: join(tmp, "data"),
    });

    expect(code).toBe(0);
  });

  it("names the field that fails validation", async () => {
    const tmp = mkdtempSync(join(tmpdir(), "arco-doctor-"));
    const vault = join(tmp, "vault");
    cpSync(fixtureVault, vault, { recursive: true });
    writeFileSync(join(vault, "perfil", "sinfecha.md"), "---\ntype: note\n---\nsin created\n");

    const logs: string[] = [];
    const spy = vi.spyOn(console, "log").mockImplementation((msg?: unknown) => {
      logs.push(String(msg));
    });
    try {
      await runDoctor({ ARCO_VAULT_PATH: vault, ARCO_DATA_DIR: join(tmp, "data") });
    } finally {
      spy.mockRestore();
    }

    const frontmatterLine = logs.find((line) => line.includes("frontmatter"));
    expect(frontmatterLine).toContain("sinfecha.md");
    expect(frontmatterLine).toMatch(/created/); // the failing field is named
  });
});

describe("runDoctor: vault push", () => {
  /** Run doctor and return its exit code plus the line about the push. */
  async function pushLine(env: NodeJS.ProcessEnv): Promise<{ code: number; line: string }> {
    const logs: string[] = [];
    const spy = vi.spyOn(console, "log").mockImplementation((msg?: unknown) => {
      logs.push(String(msg));
    });
    try {
      const code = await runDoctor(env);
      return { code, line: logs.find((log) => log.includes("vault push:")) ?? "" };
    } finally {
      spy.mockRestore();
    }
  }

  it("shows the destination and that nothing is pending", async () => {
    const temp = tempVaultWithRemote();
    const { code, line } = await pushLine({
      ARCO_VAULT_PATH: temp.vault,
      ARCO_DATA_DIR: temp.data,
    });
    expect(code).toBe(0);
    expect(line).toMatch(/^✓/);
    expect(line).toContain(temp.remote);
    expect(line).toContain("up to date");
  });

  it("warns about commits that never left the machine, with the logged reason", async () => {
    const temp = tempVaultWithRemote();
    const env = { ARCO_VAULT_PATH: temp.vault, ARCO_DATA_DIR: temp.data };
    renameSync(temp.remote, `${temp.remote}.away`);
    const { ctx, close } = createRuntime("cli", loadConfig({ env }));
    await ctx.vault.writeRaw("00-inbox/a.md", "a\n", "write a");
    await close();

    const { code, line } = await pushLine(env);
    expect(code).toBe(0); // a failed backup is a warning, not a broken setup
    expect(line).toMatch(/^!/);
    expect(line).toContain("1 commit not pushed");
    expect(line).toContain("last error:");
    expect(line).toContain("does not appear to be a git repository");
  });

  it("says how to fix the usual case: a commit made elsewhere, e.g. on github.com", async () => {
    const temp = tempVaultWithRemote();
    const env = { ARCO_VAULT_PATH: temp.vault, ARCO_DATA_DIR: temp.data };
    const other = join(temp.root, "other");
    git(temp.root, "clone", "-q", temp.remote, other);
    git(other, "commit", "-q", "--allow-empty", "-m", "edited elsewhere");
    git(other, "push", "-q");
    const { ctx, close } = createRuntime("cli", loadConfig({ env }));
    await ctx.vault.writeRaw("00-inbox/a.md", "a\n", "write a");
    await close();

    expect((await pushLine(env)).line).toMatch(/^!.*\[rejected\].*git pull --no-rebase/);
  });

  it("warns when there is no remote, no upstream, or the push is off", async () => {
    const local = tempVault();
    const noRemote = await pushLine({ ARCO_VAULT_PATH: local.vault, ARCO_DATA_DIR: local.data });
    expect(noRemote.line).toMatch(/^!.*no remote/);

    const temp = tempVaultWithRemote();
    const env = { ARCO_VAULT_PATH: temp.vault, ARCO_DATA_DIR: temp.data };
    expect((await pushLine({ ...env, ARCO_VAULT_PUSH: "false" })).line).toMatch(
      /^!.*ARCO_VAULT_PUSH/,
    );

    git(temp.vault, "branch", "--unset-upstream");
    expect((await pushLine(env)).line).toMatch(/^!.*no upstream/);
  });
});
