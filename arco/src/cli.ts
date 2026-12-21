#!/usr/bin/env node
import { Command } from "commander";
import { runDoctor } from "./doctor";
import { version } from "./version";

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
