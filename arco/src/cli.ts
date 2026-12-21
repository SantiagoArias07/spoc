#!/usr/bin/env node
import { existsSync } from "node:fs";
import { Command } from "commander";
import { runDoctor } from "./doctor";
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

await program.parseAsync(process.argv);
