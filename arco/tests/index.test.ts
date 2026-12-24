import { cpSync, mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { VaultIndex } from "../src/memory/index";
import { Vault } from "../src/memory/vault";

const here = dirname(fileURLToPath(import.meta.url));
const fixtureVault = join(here, "fixtures", "vault");

let open: VaultIndex | null = null;
afterEach(() => {
  open?.close();
  open = null;
});

function build(): { index: VaultIndex; vaultDir: string } {
  const root = mkdtempSync(join(tmpdir(), "arco-index-"));
  const vaultDir = join(root, "vault");
  cpSync(fixtureVault, vaultDir, { recursive: true });
  const index = new VaultIndex({
    dataDir: join(root, "data"),
    vault: new Vault({ vaultPath: vaultDir }),
  });
  open = index;
  return { index, vaultDir };
}

const note = (type: string, body: string) =>
  `---\ntype: ${type}\ncreated: 2026-01-01\n---\n${body}\n`;

/** Push a file's mtime forward so incremental sync notices it. */
function bumpMtime(path: string): void {
  const future = new Date(Date.now() + 5000);
  utimesSync(path, future, future);
}

describe("VaultIndex", () => {
  it("rebuild indexes valid notes and skips READMEs", async () => {
    const { index } = build();
    const stats = await index.rebuild();
    expect(stats.indexed).toBe(7); // 6 notes + 1 routine; the plantilla is excluded
    expect(stats.skipped).toBe(5);
    expect(stats.invalid).toBe(0);
    expect(index.search("estructuras").map((h) => h.path)).toContain("perfil/metas.md");
  });

  it("still indexes an invalid note by its text, marked invalid", async () => {
    const { index, vaultDir } = build();
    writeFileSync(join(vaultDir, "perfil", "roto.md"), "---\ntype: inventado\n---\npalabrarota\n");
    await index.rebuild();
    const hit = index.search("palabrarota").find((h) => h.path === "perfil/roto.md");
    expect(hit).toBeDefined(); // it did not vanish from search
    expect(hit?.valid).toBe(false); // but it is marked invalid
    expect(index.search("estructuras").find((h) => h.path === "perfil/metas.md")?.valid).toBe(true);
  });

  it("indexes frontmatter fields (aliases) so search finds them", async () => {
    const { index } = build();
    await index.rebuild();
    expect(index.search("competencias").map((h) => h.path)).toContain("perfil/habilidades.md");
  });

  it("never indexes templates", async () => {
    const { index, vaultDir } = build();
    mkdirSync(join(vaultDir, "sistema", "plantillas"), { recursive: true });
    writeFileSync(
      join(vaultDir, "sistema", "plantillas", "nota.md"),
      note("note", "plantillamarker"),
    );
    const stats = await index.rebuild();
    expect(stats.indexed).toBe(7);
    expect(index.search("plantillamarker")).toHaveLength(0);
  });

  it("incremental skips unchanged files", async () => {
    const { index } = build();
    await index.rebuild();
    expect(await index.syncIncremental()).toEqual({
      indexed: 0,
      skipped: 0,
      invalid: 0,
      removed: 0,
    });
  });

  it("incremental re-indexes an edited note", async () => {
    const { index, vaultDir } = build();
    await index.rebuild();
    const path = join(vaultDir, "perfil", "metas.md");
    writeFileSync(path, note("goal", "# Metas\nnuevapalabraunica"));
    bumpMtime(path);
    const stats = await index.syncIncremental();
    expect(stats.indexed).toBe(1);
    expect(index.search("nuevapalabraunica").map((h) => h.path)).toContain("perfil/metas.md");
  });

  it("incremental ignores a touch that does not change content", async () => {
    const { index, vaultDir } = build();
    await index.rebuild();
    bumpMtime(join(vaultDir, "perfil", "metas.md"));
    expect((await index.syncIncremental()).indexed).toBe(0);
  });

  it("incremental adds new notes and drops deleted ones", async () => {
    const { index, vaultDir } = build();
    await index.rebuild();
    writeFileSync(join(vaultDir, "00-inbox", "nueva.md"), note("note", "otracosa"));
    rmSync(join(vaultDir, "perfil", "metas.md"));
    const stats = await index.syncIncremental();
    expect(stats.indexed).toBe(1);
    expect(stats.removed).toBe(1);
    expect(index.search("estructuras")).toHaveLength(0);
    expect(index.search("otracosa").map((h) => h.path)).toContain("00-inbox/nueva.md");
  });
});
