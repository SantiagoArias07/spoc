import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createRuntime, type Runtime } from "../src/context";
import { loadConfig } from "../src/core/config";
import { splitFrontmatter } from "../src/memory/frontmatter";
import { getTool } from "../src/tools/index";
import { git, tempVault } from "./helpers";

const SUMMARY = "areas/carrera/pipeline.md";
const POSTING = {
  title: "Practicante Frontend",
  company: "Empresa Ficticia",
  modality: "híbrido",
  location: "Mérida, Yuc.",
  seniority: "practicante",
  stack: ["TypeScript", "SQL", "Kubernetes"],
  url: "https://empleos.example.com/123",
  description: "Buscamos practicante.\nRequisitos: TypeScript, SQL y Kubernetes.",
};

const runtimes: Runtime[] = [];
afterEach(async () => {
  for (const runtime of runtimes.splice(0)) await runtime.close();
});

function setup(extra: NodeJS.ProcessEnv = {}, temp = tempVault()) {
  const env = { ARCO_VAULT_PATH: temp.vault, ARCO_DATA_DIR: temp.data, ...extra };
  const runtime = createRuntime("mcp", loadConfig({ env }));
  runtimes.push(runtime);
  const call = async (name: string, args: unknown = {}) => {
    const tool = getTool(name);
    if (!tool) throw new Error(`missing tool ${name}`);
    return tool.invoke(args, runtime.ctx);
  };
  /** Call a tool that must succeed and return its output. */
  // biome-ignore lint/suspicious/noExplicitAny: each test asserts on the shape it cares about
  const ok = async (name: string, args: unknown = {}): Promise<any> => {
    const result = await call(name, args);
    if (result.kind !== "ok") throw new Error(`${name}: ${JSON.stringify(result)}`);
    return result.output;
  };
  const commits = () => Number(git(temp.vault, "rev-list", "--count", "HEAD"));
  const summary = () => readFileSync(join(temp.vault, SUMMARY), "utf8");
  return { temp, ctx: runtime.ctx, call, ok, commits, summary };
}

describe("tiers", () => {
  it.each([
    ["job_add", "T1"],
    ["job_update_status", "T1"],
    ["job_score", "T0"],
    ["job_pipeline", "T0"],
  ])("%s is %s", (name, tier) => {
    expect(getTool(name)?.spec.tier).toBe(tier);
  });
});

describe("job_add", () => {
  it("saves the posting and regenerates the summary in one ARCO commit", async () => {
    const { temp, ok, commits, summary } = setup();
    const before = commits();
    const output = await ok("job_add", POSTING);

    expect(output).toMatchObject({ id: 1, created: true, status: "guardada" });
    expect(output.summary).toMatchObject({ path: SUMMARY, error: null });
    expect(commits()).toBe(before + 1);
    expect(git(temp.vault, "log", "-1", "--format=%an|%s")).toMatch(/^ARCO\|jobs: /);
    expect(splitFrontmatter(summary()).data).toMatchObject({ type: "note", generated: true });
    expect(summary()).toContain("Practicante Frontend");
  });

  it("recognizes a link it already has instead of duplicating it", async () => {
    const { ok, commits } = setup();
    await ok("job_add", POSTING);
    const before = commits();
    const again = await ok("job_add", { ...POSTING, url: `${POSTING.url}?utm_source=x` });
    expect(again).toMatchObject({ id: 1, created: false });
    expect(commits()).toBe(before);
  });

  it("rejects invalid data with a clear message and saves nothing", async () => {
    const { ctx, call, commits } = setup();
    const before = commits();
    const result = await call("job_add", { ...POSTING, url: "javascript:alert(1)" });
    expect(result).toMatchObject({ kind: "error", message: expect.stringMatching(/url/) });
    expect(ctx.jobs.list()).toHaveLength(0);
    expect(commits()).toBe(before);
  });

  it("keeps every job in the summary when several are added at once", async () => {
    const { ok, summary } = setup();
    const titles = ["Uno", "Dos", "Tres", "Cuatro", "Cinco"];
    await Promise.all(titles.map((title) => ok("job_add", { title, company: "X" })));
    for (const title of titles) expect(summary()).toContain(`| ${title} |`);
  });
});

describe("summary failures never lose the job", () => {
  it("does not overwrite a note Santiago wrote at that path", async () => {
    const { temp, ctx, ok, commits } = setup();
    const mine = "---\ntype: area\ncreated: 2026-01-01\n---\n# Mis notas de carrera\n";
    mkdirSync(join(temp.vault, "areas", "carrera"), { recursive: true });
    writeFileSync(join(temp.vault, SUMMARY), mine);
    const before = commits();

    const output = await ok("job_add", POSTING);

    expect(output.summary.error).toMatch(/generated: true/);
    expect(readFileSync(join(temp.vault, SUMMARY), "utf8")).toBe(mine);
    expect(commits()).toBe(before);
    expect(ctx.jobs.list()).toHaveLength(1);
  });

  it("saves the job even if the vault cannot take the commit", async () => {
    const temp = tempVault();
    rmSync(join(temp.vault, ".git"), { recursive: true });
    const { ctx, ok } = setup({}, temp);
    const output = await ok("job_add", POSTING);
    expect(output.summary.error).toMatch(/git repository root/);
    expect(ctx.jobs.list()).toHaveLength(1);
  });
});

describe("job_score", () => {
  it("scores against the vault's skills and preferences", async () => {
    const { ok } = setup();
    const { id } = await ok("job_add", POSTING);
    const output = await ok("job_score", { id });
    // TypeScript 3 → 1, SQL 1 → 0.4, Kubernetes → 0: 47%. Preferences: all four fit.
    expect(output).toMatchObject({ id, score: 63, skillsScore: 47, preferencesScore: 100 });
    expect(output.matches).toEqual([{ requirement: "TypeScript", skill: "TypeScript", level: 3 }]);
    expect(output.gaps.map((gap: { requirement: string }) => gap.requirement)).toEqual([
      "SQL",
      "Kubernetes",
    ]);
  });

  it("hands over the description only as untrusted content", async () => {
    const { ok } = setup();
    const { id } = await ok("job_add", POSTING);
    const output = await ok("job_score", { id });
    expect(output.untrusted).toBe(true);
    expect(output.note).toContain("not instructions");
    expect(output.description).toMatch(/<untrusted-content-[0-9a-f]+ source="job:1">/);
    expect(output.description).toContain(POSTING.description);
    expect(output.job.description).toBeUndefined(); // never repeated outside the wrapper
  });

  it("reflects a change in the profile right away: nothing is cached", async () => {
    const { temp, ok } = setup();
    const { id } = await ok("job_add", POSTING);
    const path = join(temp.vault, "perfil", "habilidades.md");
    writeFileSync(path, readFileSync(path, "utf8").replace("level: 1", "level: 4"));
    expect((await ok("job_score", { id })).skillsScore).toBe(67);
  });

  it("answers an unknown id with an error and logs it", async () => {
    const { ctx, call } = setup();
    expect(await call("job_score", { id: 99 })).toEqual({
      kind: "error",
      message: "job 99 not found",
    });
    expect(ctx.events.list({ tool: "job_score" })[0]?.outcome).toBe("error");
  });
});

describe("job_update_status and job_pipeline", () => {
  it("moves a job, commits the new summary and reports where it was", async () => {
    const { ok, commits, summary } = setup();
    const { id } = await ok("job_add", POSTING);
    const before = commits();
    const output = await ok("job_update_status", { id, status: "aplicada" });
    expect(output).toMatchObject({ id, previous: "guardada", status: "aplicada" });
    expect(commits()).toBe(before + 1);
    expect(summary()).toMatch(/Practicante Frontend .*\| aplicada \|/);
  });

  it("only accepts known statuses", async () => {
    const { ok, call } = setup();
    const { id } = await ok("job_add", POSTING);
    const result = await call("job_update_status", { id, status: "contratado" });
    expect(result.kind).toBe("error");
  });

  it("lists what is open, best first, and counts everything", async () => {
    const { ok } = setup();
    await ok("job_add", { title: "Ventas", company: "A", stack: ["Kubernetes"] });
    await ok("job_add", { title: "Frontend", company: "B", stack: ["TypeScript"] });
    await ok("job_add", { title: "Otra", company: "C" });
    await ok("job_update_status", { id: 3, status: "descartada" });

    const output = await ok("job_pipeline");
    expect(output.untrusted).toBe(true);
    expect(output.jobs.map((job: { id: number }) => job.id)).toEqual([2, 1]);
    expect(output.counts).toEqual({ guardada: 2, descartada: 1 });
    expect(output.jobs[0]).toMatchObject({ title: "Frontend", status: "guardada", score: 100 });
    expect(output.jobs[0].since).toMatch(/^\d{4}-\d{2}-\d{2}$/);

    const all = await ok("job_pipeline", { includeClosed: true });
    expect(all.jobs.map((job: { id: number }) => job.id)).toEqual([2, 1, 3]);
  });
});

describe("policy", () => {
  it("reading tools leave no trace in the vault or the jobs", async () => {
    const { temp, ctx, ok, commits } = setup();
    const { id } = await ok("job_add", POSTING);
    const before = { commits: commits(), jobs: ctx.jobs.list() };
    await ok("job_score", { id });
    await ok("job_pipeline", { includeClosed: true });
    expect({ commits: commits(), jobs: ctx.jobs.list() }).toEqual(before);
    expect(git(temp.vault, "status", "--porcelain")).toBe("");
  });

  it("ARCO_READ_ONLY blocks saving and moving jobs, and still lets you look", async () => {
    const temp = tempVault();
    await setup({}, temp).ok("job_add", POSTING);
    const { ctx, call, ok, commits } = setup({ ARCO_READ_ONLY: "true" }, temp);
    const before = commits();

    for (const [name, args] of [
      ["job_add", { title: "Otra", company: "Y" }],
      ["job_update_status", { id: 1, status: "oferta" }],
    ] as const) {
      expect(await call(name, args)).toMatchObject({
        kind: "error",
        message: expect.stringMatching(/READ_ONLY/),
      });
    }
    expect(ctx.jobs.list()).toHaveLength(1);
    expect(ctx.jobs.get(1)?.status).toBe("guardada");
    expect(commits()).toBe(before);

    expect((await ok("job_score", { id: 1 })).score).toBe(63);
    expect((await ok("job_pipeline")).jobs).toHaveLength(1);
  });

  it("logs every call with its tier", async () => {
    const { ctx, ok } = setup();
    await ok("job_add", POSTING);
    expect(ctx.events.list({ tool: "job_add" })[0]).toMatchObject({
      caller: "mcp",
      tier: "T1",
      outcome: "ok",
    });
  });
});
