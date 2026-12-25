#!/usr/bin/env node
import { existsSync } from "node:fs";
import { createInterface } from "node:readline/promises";
import { fileURLToPath } from "node:url";
import { Command } from "commander";
import { renderApproval, runApprove, runReject, type Tty } from "./approvals-cli";
import { createRuntime } from "./context";
import { loadConfig } from "./core/config";
import { runDoctor } from "./doctor";
import { startStdioServer } from "./gateway/mcpServer";
import { VaultIndex } from "./memory/index";
import { Vault } from "./memory/vault";
// Importing the barrel registers every tool via defineTool.
import { appliers, getTool, listTools } from "./tools/index";
import { version } from "./version";

// Load this checkout's .env if present; loadConfig still reads process.env. Never the one in the
// current directory: an MCP client may start ARCO inside somebody else's project.
// Explicit env vars win over .env (Node precedence), which is what keeps the real vault safe.
const envFile = fileURLToPath(new URL("../../.env", import.meta.url));
if (existsSync(envFile)) {
  process.loadEnvFile(envFile);
}

/** A real terminal prompt for approvals; isTty is false under a non-interactive shell. */
function realTty(): Tty {
  return {
    isTty: Boolean(process.stdin.isTTY),
    async ask(question: string): Promise<string> {
      const rl = createInterface({ input: process.stdin, output: process.stdout });
      try {
        return await rl.question(question);
      } finally {
        rl.close();
      }
    },
  };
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

program
  .command("mcp")
  .description("Run the MCP server over stdio (for Claude Desktop / Claude Code)")
  .action(() => {
    const { ctx, close } = createRuntime("mcp");
    // Clients stop the server with SIGTERM. Let a push in progress end and be logged first.
    process.once("SIGTERM", () => void close().finally(() => process.exit()));
    // stdout is the JSON-RPC channel; diagnostics go to stderr only.
    process.stderr.write("arco: MCP server listening on stdio\n");
    startStdioServer(ctx, version);
  });

const tools = program.command("tools").description("List and invoke ARCO tools");

tools
  .command("list")
  .description("List registered tools with their risk tier")
  .action(() => {
    for (const tool of listTools()) {
      console.log(`${tool.spec.tier}\t${tool.spec.name}\t${tool.spec.title}`);
    }
  });

tools
  .command("call <name>")
  .description("Invoke a tool through the policy engine (for local testing)")
  .option("--json <json>", "tool arguments as a JSON object", "{}")
  .action(async (name: string, options: { json: string }) => {
    let args: unknown;
    try {
      args = JSON.parse(options.json);
    } catch {
      console.error("--json must be valid JSON");
      process.exitCode = 1;
      return;
    }
    const tool = getTool(name);
    if (!tool) {
      console.error(`unknown tool: ${name}`);
      process.exitCode = 1;
      return;
    }
    const { ctx, close } = createRuntime("cli");
    try {
      const result = await tool.invoke(args, ctx);
      if (result.kind === "ok") {
        console.log(JSON.stringify(result.output, null, 2));
      } else if (result.kind === "pending_approval") {
        console.log(`pending approval #${result.approvalId}\n${result.summary}`);
      } else {
        console.error(result.message);
        process.exitCode = 1;
      }
    } finally {
      await close();
    }
  });

const approvals = program
  .command("approvals")
  .description("Review and decide pending T2/T3 approvals");

approvals
  .command("list")
  .description("List approvals")
  .option("--pending", "only pending approvals")
  .action(async (options: { pending?: boolean }) => {
    const { ctx, close } = createRuntime("cli");
    try {
      const rows = ctx.approvals.list(options.pending ? { status: "pending" } : {});
      if (rows.length === 0) {
        console.log("no approvals");
        return;
      }
      for (const approval of rows) {
        console.log(
          `#${approval.id}\t${approval.status}\t${approval.tool}\t${approval.summary.split("\n")[0]}`,
        );
      }
    } finally {
      await close();
    }
  });

approvals
  .command("approve <id>")
  .description("Approve and apply a pending change (interactive terminal only)")
  .action(async (idArg: string) => {
    const id = Number(idArg);
    const { ctx, close } = createRuntime("cli");
    try {
      const approval = ctx.approvals.get(id);
      if (approval) console.log(`${renderApproval(approval)}\n`);
      const outcome = await runApprove(id, ctx, realTty(), appliers(ctx));
      console.log(outcome.message);
      if (!outcome.ok) process.exitCode = 1;
    } finally {
      await close();
    }
  });

approvals
  .command("reject <id>")
  .description("Reject a pending change (interactive terminal only)")
  .action(async (idArg: string) => {
    const id = Number(idArg);
    const { ctx, close } = createRuntime("cli");
    try {
      const approval = ctx.approvals.get(id);
      if (approval) console.log(`${renderApproval(approval)}\n`);
      const outcome = await runReject(id, ctx, realTty());
      console.log(outcome.message);
      if (!outcome.ok) process.exitCode = 1;
    } finally {
      await close();
    }
  });

await program.parseAsync(process.argv);
