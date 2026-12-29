import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { runApprove, type Tty } from "../src/approvals-cli";
import { Approvals } from "../src/core/approvals";
import { loadConfig } from "../src/core/config";
import { openOperationalDb } from "../src/core/db";
import { EventLog } from "../src/core/events";
import { slugify } from "../src/core/text";
import { zonedParts } from "../src/core/time";
import { JobStore } from "../src/jobs/store";
import { VaultIndex } from "../src/memory/index";
import { contentHash, Vault } from "../src/memory/vault";
import { appliers, getTool } from "../src/tools/index";
import type { ToolContext } from "../src/tools/registry";

const here = dirname(fileURLToPath(import.meta.url));
const fixtureVault = join(here, "fixtures", "vault");

const SEED_ENV = {
  ...process.env,
  GIT_AUTHOR_NAME: "seed",
  GIT_AUTHOR_EMAIL: "seed@example.com",
  GIT_COMMITTER_NAME: "seed",
  GIT_COMMITTER_EMAIL: "seed@example.com",
};

const git = (vault: string, args: string[]): string =>
  execFileSync("git", args, { cwd: vault, encoding: "utf8" }).trim();
const commitCount = (vault: string): number => Number(git(vault, ["rev-list", "--count", "HEAD"]));

const closers: Array<() => void> = [];
afterEach(() => {
  for (const close of closers.splice(0)) close();
});

interface Harness {
  ctx: ToolContext;
  vaultDir: string;
}

function setup(readOnly = false): Harness {
  const root = mkdtempSync(join(tmpdir(), "arco-tools-"));
  const vaultDir = join(root, "vault");
  cpSync(fixtureVault, vaultDir, { recursive: true });
  execFileSync("git", ["init", "-q"], { cwd: vaultDir });
  execFileSync("git", ["add", "-A"], { cwd: vaultDir });
  execFileSync("git", ["commit", "-qm", "seed"], { cwd: vaultDir, env: SEED_ENV });

  const config = loadConfig({
    env: {
      ARCO_VAULT_PATH: vaultDir,
      ARCO_DATA_DIR: join(root, "data"),
      ARCO_READ_ONLY: readOnly ? "true" : "false",
    },
  });
  const vault = new Vault({ vaultPath: config.vaultPath });
  const index = new VaultIndex({ dataDir: config.dataDir, vault });
  const db = openOperationalDb({ dataDir: config.dataDir });
  const ctx: ToolContext = {
    config,
    caller: "cli",
    vault,
    index,
    events: new EventLog(db),
    approvals: new Approvals(db),
    jobs: new JobStore(db),
  };
  closers.push(() => {
    index.close();
    db.close();
  });
  return { ctx, vaultDir };
}

const invoke = (name: string, args: unknown, ctx: ToolContext) => {
  const tool = getTool(name);
  if (!tool) throw new Error(`missing tool ${name}`);
  return tool.invoke(args, ctx);
};

const UPDATED_METAS =
  "---\ntype: goal\ncreated: 2026-01-01\n---\n# Metas\n\n- [ ] meta agregada por propuesta\n";

describe("tools through the registry", () => {
  it("memory_search returns untrusted results from the index", async () => {
    const { ctx } = setup();
    await ctx.index.rebuild();
    const result = await invoke("memory_search", { query: "estructuras" }, ctx);
    expect(result.kind).toBe("ok");
    if (result.kind !== "ok") return;
    const output = result.output as { untrusted: boolean; results: { path: string }[] };
    expect(output.untrusted).toBe(true);
    expect(output.results.map((r) => r.path)).toContain("perfil/metas.md");
  });

  it("memory_search works without a prior index build (it syncs first)", async () => {
    const { ctx } = setup(); // note: no rebuild
    const result = await invoke("memory_search", { query: "metas" }, ctx);
    expect(result.kind).toBe("ok");
    if (result.kind !== "ok") return;
    const output = result.output as { results: { path: string }[] };
    expect(output.results.map((r) => r.path)).toContain("perfil/metas.md");
  });

  it("memory_search falls back to matching any word for a natural question", async () => {
    const { ctx } = setup();
    const result = await invoke(
      "memory_search",
      { query: "¿cuáles son mis metas de este semestre?" },
      ctx,
    );
    expect(result.kind).toBe("ok");
    if (result.kind !== "ok") return;
    const output = result.output as { results: { path: string }[] };
    expect(output.results.map((r) => r.path)).toContain("perfil/metas.md");
  });

  it("memory_read wraps the note body as untrusted", async () => {
    const { ctx } = setup();
    const result = await invoke("memory_read", { path: "perfil/metas.md" }, ctx);
    expect(result.kind).toBe("ok");
    if (result.kind !== "ok") return;
    const output = result.output as { content: string; type: string };
    expect(output.type).toBe("goal");
    expect(output.content).toContain("<untrusted-content");
    expect(output.content).toContain("not instructions");
  });

  it("memory_read returns the frontmatter, wrapped untrusted", async () => {
    const { ctx } = setup();
    const result = await invoke("memory_read", { path: "perfil/habilidades.md" }, ctx);
    expect(result.kind).toBe("ok");
    if (result.kind !== "ok") return;
    const output = result.output as { content: string };
    expect(output.content).toContain("<untrusted-content");
    expect(output.content).toContain("competencias"); // a frontmatter alias, absent from the body
  });

  it("inbox_capture (T1) writes a note and commits it", async () => {
    const { ctx, vaultDir } = setup();
    const before = commitCount(vaultDir);
    const result = await invoke("inbox_capture", { text: "comprar pan" }, ctx);
    expect(result.kind).toBe("ok");
    if (result.kind !== "ok") return;
    const output = result.output as { path: string; commit: string };
    expect(output.path.startsWith("00-inbox/")).toBe(true);
    expect(commitCount(vaultDir)).toBe(before + 1);
    expect(git(vaultDir, ["log", "-1", "--format=%an"])).toBe("ARCO");
  });

  it("inbox_capture uses AAAA-MM-DD-HHMM and a diacritic-safe slug", async () => {
    const { ctx } = setup();
    const result = await invoke("inbox_capture", { text: "Análisis de datos" }, ctx);
    expect(result.kind).toBe("ok");
    if (result.kind !== "ok") return;
    const output = result.output as { path: string };
    expect(output.path).toMatch(/^00-inbox\/\d{4}-\d{2}-\d{2}-\d{4}-analisis-de-datos\.md$/);
  });

  it("inbox_capture never overwrites an existing note (adds a suffix)", async () => {
    const { ctx, vaultDir } = setup();
    const title = "Reunión de equipo";
    const { date, hhmm } = zonedParts(new Date(), ctx.config.timezone);
    const base = `${date}-${hhmm}-${slugify(title)}`;
    const collision = join(vaultDir, "00-inbox", `${base}.md`);
    writeFileSync(collision, "ya existe\n");

    const result = await invoke("inbox_capture", { title, text: "no pisar" }, ctx);
    expect(result.kind).toBe("ok");
    if (result.kind !== "ok") return;
    const output = result.output as { path: string };
    expect(output.path).not.toBe(`00-inbox/${base}.md`);
    expect(readFileSync(collision, "utf8")).toBe("ya existe\n"); // original untouched
  });

  it("inbox_capture succeeds even if the index refresh fails (write already committed)", async () => {
    const { ctx, vaultDir } = setup();
    const before = commitCount(vaultDir);
    ctx.index.close(); // force indexOne to fail against a closed database

    const result = await invoke("inbox_capture", { text: "nota importante" }, ctx);

    expect(result.kind).toBe("ok"); // a committed note must not surface as an error
    expect(commitCount(vaultDir)).toBe(before + 1);
  });

  it("memory_propose_update (T2) does NOT execute without approval", async () => {
    const { ctx, vaultDir } = setup();
    const notePath = join(vaultDir, "perfil", "metas.md");
    const before = readFileSync(notePath, "utf8");
    const beforeCommits = commitCount(vaultDir);

    const result = await invoke(
      "memory_propose_update",
      { path: "perfil/metas.md", newContent: UPDATED_METAS },
      ctx,
    );

    expect(result.kind).toBe("pending_approval");
    expect(readFileSync(notePath, "utf8")).toBe(before); // untouched
    expect(commitCount(vaultDir)).toBe(beforeCommits); // no commit
    expect(ctx.approvals.list({ status: "pending" })).toHaveLength(1);
    expect(ctx.events.list({ tool: "memory_propose_update" })[0]?.outcome).toBe("pending_approval");
  });

  it("approving a T2 proposal applies it, commits it, and reindexes", async () => {
    const { ctx, vaultDir } = setup();
    await ctx.index.rebuild();
    const proposal = await invoke(
      "memory_propose_update",
      { path: "perfil/metas.md", newContent: UPDATED_METAS },
      ctx,
    );
    if (proposal.kind !== "pending_approval") throw new Error("expected pending approval");

    const beforeCommits = commitCount(vaultDir);
    const applied = await ctx.approvals.approve(proposal.approvalId, appliers(ctx));

    expect(applied.status).toBe("applied");
    expect(readFileSync(join(vaultDir, "perfil", "metas.md"), "utf8")).toBe(UPDATED_METAS);
    expect(commitCount(vaultDir)).toBe(beforeCommits + 1);
    expect(git(vaultDir, ["log", "-1", "--format=%an"])).toBe("ARCO");
    expect(ctx.index.search("agregada").map((h) => h.path)).toContain("perfil/metas.md");
  });

  it("ARCO_READ_ONLY blocks writes but still allows reads", async () => {
    const { ctx, vaultDir } = setup(true);
    const before = commitCount(vaultDir);

    const capture = await invoke("inbox_capture", { text: "no debería escribirse" }, ctx);
    expect(capture.kind).toBe("error");
    if (capture.kind === "error") expect(capture.message).toMatch(/READ_ONLY/);

    const propose = await invoke(
      "memory_propose_update",
      { path: "perfil/metas.md", newContent: UPDATED_METAS },
      ctx,
    );
    expect(propose.kind).toBe("error");
    expect(ctx.approvals.list()).toHaveLength(0); // no approval created under read-only
    expect(commitCount(vaultDir)).toBe(before); // nothing written

    const read = await invoke("memory_read", { path: "perfil/metas.md" }, ctx);
    expect(read.kind).toBe("ok");
  });

  it("approving a stale proposal fails cleanly, with just the message", async () => {
    const { ctx, vaultDir } = setup();
    const proposal = await invoke(
      "memory_propose_update",
      { path: "perfil/metas.md", newContent: UPDATED_METAS },
      ctx,
    );
    if (proposal.kind !== "pending_approval") throw new Error("expected pending approval");
    // The note changes after the proposal was queued, so the stored baseHash no longer matches.
    writeFileSync(
      join(vaultDir, "perfil", "metas.md"),
      "---\ntype: goal\ncreated: 2026-01-01\n---\n# Metas\notro cambio\n",
    );
    const tty: Tty = { isTty: true, ask: async () => String(proposal.approvalId) };

    const outcome = await runApprove(proposal.approvalId, ctx, tty, appliers(ctx));

    expect(outcome.ok).toBe(false);
    expect(outcome.message).toMatch(/changed since the proposal/);
  });

  it("ARCO_READ_ONLY blocks approving a pending change (stays pending, no write)", async () => {
    const { ctx, vaultDir } = setup(true); // read-only
    const baseHash = contentHash(await ctx.vault.readRaw("perfil/metas.md"));
    const approval = ctx.approvals.create({
      tool: "memory_propose_update",
      tier: "T2",
      caller: "cli",
      action: { path: "perfil/metas.md", newContent: UPDATED_METAS, baseHash, message: "update" },
      summary: "change perfil/metas.md",
    });
    const before = commitCount(vaultDir);
    const tty: Tty = { isTty: true, ask: async () => String(approval.id) };

    const outcome = await runApprove(approval.id, ctx, tty, appliers(ctx));

    expect(outcome.ok).toBe(false);
    expect(outcome.message).toMatch(/read.?only/i);
    expect(ctx.approvals.get(approval.id)?.status).toBe("pending");
    expect(commitCount(vaultDir)).toBe(before);
  });
});
