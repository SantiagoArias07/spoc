import { type ChildProcess, spawn } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { createRuntime, type Runtime } from "../src/context";
import { loadConfig } from "../src/core/config";
import { Vault } from "../src/memory/vault";
import { getTool } from "../src/tools/index";
import { git, type TempVault, tempVault } from "./helpers";

const repoRoot = fileURLToPath(new URL("../..", import.meta.url));
const writer = fileURLToPath(new URL("./fixtures/writer.ts", import.meta.url));

const runtimes: Runtime[] = [];
const children: ChildProcess[] = [];
afterEach(async () => {
  for (const child of children.splice(0)) child.kill("SIGKILL");
  for (const runtime of runtimes.splice(0)) await runtime.close();
});

function setup() {
  const temp = tempVault();
  const env = { ARCO_VAULT_PATH: temp.vault, ARCO_DATA_DIR: temp.data, ARCO_VAULT_PUSH: "false" };
  const runtime = createRuntime("cli", loadConfig({ env }));
  runtimes.push(runtime);
  const ok = async (name: string, input: unknown) => {
    const result = await getTool(name)?.invoke(input, runtime.ctx);
    if (result?.kind !== "ok") throw new Error(`${name}: ${JSON.stringify(result)}`);
    return result.output as { path: string; commit: string };
  };
  return { temp, ok };
}

/** Another ARCO process on the same vault, once it says it is ready. */
async function start(mode: "write" | "hold", temp: TempVault, name = "x"): Promise<ChildProcess> {
  const args = ["--import", "tsx", writer, mode, temp.vault, temp.data, name];
  const child = spawn(process.execPath, args, { cwd: repoRoot, stdio: ["pipe", "pipe", "pipe"] });
  children.push(child);
  let errors = "";
  child.stderr?.on("data", (chunk) => {
    errors += chunk;
  });
  await new Promise<void>((ready, fail) => {
    child.stdout?.once("data", () => ready());
    child.once("exit", (code) => fail(new Error(`writer exited with ${code}: ${errors}`)));
  });
  return child;
}

const exitCode = (child: ChildProcess): Promise<number | null> =>
  new Promise((done) => child.once("exit", done));

const lines = (path: string): string[] =>
  readFileSync(path, "utf8")
    .split("\n")
    .filter((line) => line.startsWith("- "))
    .map((line) => line.replace(/^- \d\d:\d\d /, ""))
    .sort();

const captures = (temp: TempVault, slug: string): string[] =>
  readdirSync(join(temp.vault, "00-inbox"))
    .filter((file) => file.includes(slug))
    .map((file) => readFileSync(join(temp.vault, "00-inbox", file), "utf8").trim())
    .map((text) => text.split("\n").at(-1) ?? "")
    .sort();

const journals = (temp: TempVault): string[] =>
  git(temp.vault, "log", "--format=", "--name-only", "--grep=^journal:")
    .split("\n")
    .filter((path, i, all) => path !== "" && all.indexOf(path) === i);

const TEXTS = ["uno", "dos", "tres", "cuatro", "cinco"];

describe("parallel writes in one process", () => {
  it("5 journal lines at once are 5 lines", async () => {
    const { temp, ok } = setup();
    await Promise.all(TEXTS.map((text) => ok("journal_append", { text })));
    const all = journals(temp).flatMap((path) => lines(join(temp.vault, path)));
    expect(all.sort()).toEqual([...TEXTS].sort());
  });

  it("5 captures with the same title are 5 files, each with its own text", async () => {
    const { temp, ok } = setup();
    const outputs = await Promise.all(
      TEXTS.map((text) => ok("inbox_capture", { title: "Misma idea", text })),
    );
    expect(new Set(outputs.map(({ path }) => path)).size).toBe(5);
    outputs.forEach(({ path }, i) => {
      const text = TEXTS[i] ?? "";
      expect(readFileSync(join(temp.vault, path), "utf8").trim().endsWith(text)).toBe(true);
    });
  });
});

describe("two ARCO processes on one vault", () => {
  it("lose no note that answered ok", async () => {
    const { temp } = setup();
    const both = await Promise.all([start("write", temp, "a"), start("write", temp, "b")]);
    const exits = both.map(exitCode);
    for (const child of both) child.stdin?.write("go\n");
    expect(await Promise.all(exits)).toEqual([0, 0]);

    const expected = ["a", "b"].flatMap((name) => [1, 2, 3, 4, 5].map((n) => `${name}-${n}`));
    expect(journals(temp).flatMap((path) => lines(join(temp.vault, path)))).toEqual(expected);
    expect(captures(temp, "misma-idea")).toEqual(expected);
    expect(git(temp.vault, "status", "--porcelain")).toBe("");
    expect(git(temp.vault, "rev-list", "--count", "HEAD")).toBe("21"); // seed + 20 writes
  }, 30_000);

  it("a busy vault is a clear error, and a dead process does not keep the lock", async () => {
    const { temp } = setup();
    const holder = await start("hold", temp);

    const impatient = new Vault({ vaultPath: temp.vault, lockTimeoutMs: 200 });
    let ticks = 0;
    const timer = setInterval(() => ticks++, 10);
    await expect(impatient.writeRaw("00-inbox/a.md", "a\n", "a")).rejects.toThrow(/vault is busy/);
    clearInterval(timer);
    expect(ticks).toBeGreaterThan(3); // waiting does not block the event loop
    expect(existsSync(join(temp.vault, "00-inbox", "a.md"))).toBe(false);

    const waiting = new Vault({ vaultPath: temp.vault }).writeRaw("00-inbox/b.md", "b\n", "b");
    const died = exitCode(holder);
    holder.kill("SIGKILL");
    await died;
    expect((await waiting).committed).toBe(true);
  }, 30_000);
});
