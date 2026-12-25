import { Approvals } from "./core/approvals";
import { type Config, loadConfig } from "./core/config";
import { openOperationalDb } from "./core/db";
import { EventLog } from "./core/events";
import { JobStore } from "./jobs/store";
import { VaultIndex } from "./memory/index";
import { PUSH_EVENT, VaultPusher } from "./memory/push";
import { Vault } from "./memory/vault";
import type { Caller, ToolContext } from "./tools/registry";

export interface Runtime {
  ctx: ToolContext;
  /** Waits for a push in progress (so its result is logged), then closes the databases. */
  close(): Promise<void>;
}

/** Open the vault, index and operational db, and assemble a ToolContext. */
export function createRuntime(caller: Caller, config: Config = loadConfig()): Runtime {
  const db = openOperationalDb({ dataDir: config.dataDir });
  const events = new EventLog(db);
  const pusher = new VaultPusher({
    vaultPath: config.vaultPath,
    onResult: ({ ok, remote, branch, commit, error, durationMs }) => {
      events.record({
        caller,
        tool: PUSH_EVENT,
        tier: "T3", // it leaves the machine; docs/adr/0009 is why it needs no approval
        argsSummary: { remote, branch, commit },
        outcome: ok ? "ok" : "error",
        resultSummary: error === undefined ? undefined : { error },
        durationMs,
      });
    },
  });
  const vault = new Vault({
    vaultPath: config.vaultPath,
    onCommit: config.vaultPush ? () => pusher.request() : undefined,
  });
  const index = new VaultIndex({ dataDir: config.dataDir, vault });
  const ctx: ToolContext = {
    config,
    caller,
    vault,
    index,
    events,
    approvals: new Approvals(db, { events }),
    jobs: new JobStore(db),
  };
  return {
    ctx,
    close: async () => {
      await pusher.flush();
      index.close();
      db.close();
    },
  };
}
