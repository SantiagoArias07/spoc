import { cpSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import { runDoctor } from "../src/doctor";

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
