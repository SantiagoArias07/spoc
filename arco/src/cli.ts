#!/usr/bin/env node
import { existsSync } from "node:fs";
import { Command } from "commander";
import { loadConfig } from "./core/config";
import { runDoctor } from "./doctor";
import { VaultIndex } from "./memory/index";
import { Vault } from "./memory/vault";
import { version } from "./version";

// Load .env from the current directory if present; loadConfig still reads process.env.
if (existsSync(".env")) {
  process.loadEnvFile(".env");
}

const program = new Command();

program
  .name("arco")
  .description("ARCO — personal operations engine for SPOC + ARCO")
  .version(version);

program
  .command("doctor")
  .description("Check configuration, vault structure and the data directory")
  .action(async () => {
    process.exitCode = await runDoctor();
  });

program
  .command("index")
  .description("Build or refresh the vault search index")
  .option("--rebuild", "drop and rebuild the whole index from the vault")
  .action(async (options: { rebuild?: boolean }) => {
    const config = loadConfig();
    const vault = new Vault({ vaultPath: config.vaultPath });
    const index = new VaultIndex({ dataDir: config.dataDir, vault });
    try {
      const stats = options.rebuild ? await index.rebuild() : await index.syncIncremental();
      console.log(
        `index: ${stats.indexed} notes, ${stats.skipped} skipped, ${stats.invalid} invalid, ${stats.removed} removed`,
      );
    } finally {
      index.close();
    }
  });

await program.parseAsync(process.argv);
