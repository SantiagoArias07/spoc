import { Approvals } from "./core/approvals";
import { loadConfig } from "./core/config";
import { openOperationalDb } from "./core/db";
import { EventLog } from "./core/events";
import { VaultIndex } from "./memory/index";
import { Vault } from "./memory/vault";
import type { Caller, ToolContext } from "./tools/registry";

export interface Runtime {
  ctx: ToolContext;
  close(): void;
}

/** Open the vault, index and operational db, and assemble a ToolContext. */
export function createRuntime(caller: Caller): Runtime {
  const config = loadConfig();
  const vault = new Vault({ vaultPath: config.vaultPath });
  const index = new VaultIndex({ dataDir: config.dataDir, vault });
  const db = openOperationalDb({ dataDir: config.dataDir });
  const events = new EventLog(db);
  const ctx: ToolContext = {
    config,
    caller,
    vault,
    index,
    events,
    approvals: new Approvals(db, { events }),
  };
  return {
    ctx,
    close: () => {
      index.close();
      db.close();
    },
  };
}
