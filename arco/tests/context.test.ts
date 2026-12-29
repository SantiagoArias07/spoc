import { renameSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createRuntime } from "../src/context";
import { loadConfig } from "../src/core/config";
import { openOperationalDb } from "../src/core/db";
import { EventLog, type EventRecord } from "../src/core/events";
import { getTool } from "../src/tools/index";
import { git, type TempVault, tempVault, tempVaultWithRemote } from "./helpers";

const configFor = (temp: TempVault, extra: NodeJS.ProcessEnv = {}) =>
  loadConfig({ env: { ARCO_VAULT_PATH: temp.vault, ARCO_DATA_DIR: temp.data, ...extra } });

/** Capture a note through the real runtime, close it, and return what the log kept. */
async function capture(
  temp: TempVault,
  extra: NodeJS.ProcessEnv = {},
): Promise<{ kind: string | undefined; pushes: EventRecord[] }> {
  const { ctx, close } = createRuntime("mcp", configFor(temp, extra));
  const result = await getTool("inbox_capture")?.invoke({ text: "comprar pan" }, ctx);
  await close(); // waits for the push, so the event is in the log when this returns

  const db = openOperationalDb({ dataDir: temp.data });
  try {
    return { kind: result?.kind, pushes: new EventLog(db).list({ tool: "vault_push" }) };
  } finally {
    db.close();
  }
}

describe("createRuntime: vault push", () => {
  it("backs up a capture and logs the push", async () => {
    const temp = tempVaultWithRemote();
    const { kind, pushes } = await capture(temp);
    expect(kind).toBe("ok");
    expect(git(temp.remote, "rev-parse", "main")).toBe(git(temp.vault, "rev-parse", "HEAD"));
    expect(pushes).toHaveLength(1);
    expect(pushes[0]).toMatchObject({
      caller: "mcp",
      tier: "T3", // it leaves the machine: whoever audits T3 has to find it
      outcome: "ok",
      argsSummary: { remote: "origin", branch: "main" },
    });
  });

  it("a failed push is only logged: the capture still succeeds", async () => {
    const temp = tempVaultWithRemote();
    renameSync(temp.remote, `${temp.remote}.away`);
    const { kind, pushes } = await capture(temp);
    expect(kind).toBe("ok");
    expect(git(temp.vault, "log", "-1", "--format=%an")).toBe("ARCO");
    expect(pushes[0]?.outcome).toBe("error");
    expect(JSON.stringify(pushes[0]?.resultSummary)).toMatch(/does not appear to be a git repo/);
  });

  it("ARCO_VAULT_PUSH=false keeps commits local", async () => {
    const temp = tempVaultWithRemote();
    const before = git(temp.remote, "rev-parse", "main");
    const { kind, pushes } = await capture(temp, { ARCO_VAULT_PUSH: "false" });
    expect(kind).toBe("ok");
    expect(pushes).toHaveLength(0);
    expect(git(temp.remote, "rev-parse", "main")).toBe(before);
  });

  it("ARCO_READ_ONLY writes nothing, so it pushes nothing", async () => {
    const temp = tempVaultWithRemote();
    const { kind, pushes } = await capture(temp, { ARCO_READ_ONLY: "true" });
    expect(kind).toBe("error");
    expect(pushes).toHaveLength(0);
  });

  it("a vault without a remote works as before, with nothing to log", async () => {
    const { kind, pushes } = await capture(tempVault());
    expect(kind).toBe("ok");
    expect(pushes).toHaveLength(0);
  });

  it("does not offer the push as a tool: no client can trigger or redirect it", () => {
    expect(getTool("vault_push")).toBeUndefined();
  });
});
