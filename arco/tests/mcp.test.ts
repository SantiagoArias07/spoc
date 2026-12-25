import { cpSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Client as ClientV2 } from "@modelcontextprotocol/client";
import { StdioClientTransport as StdioV2 } from "@modelcontextprotocol/client/stdio";
// v1 client, only to prove the v2 server still answers an older client (contract test).
import { Client as ClientV1 } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport as StdioV1 } from "@modelcontextprotocol/sdk/client/stdio.js";
import { describe, expect, it, vi } from "vitest";
import { openOperationalDb } from "../src/core/db";
import { EventLog } from "../src/core/events";
import { git, tempVaultWithRemote } from "./helpers";

const here = dirname(fileURLToPath(import.meta.url));
const fixtureVault = join(here, "fixtures", "vault");
const cliPath = resolve(here, "..", "src", "cli.ts");

/** Child env with PATH etc. plus an explicit temp vault, so the real vault is never touched. */
function serverParams() {
  const root = mkdtempSync(join(tmpdir(), "arco-mcp-"));
  const vaultDir = join(root, "vault");
  cpSync(fixtureVault, vaultDir, { recursive: true });
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (value !== undefined) env[key] = value;
  }
  env.ARCO_VAULT_PATH = vaultDir;
  env.ARCO_DATA_DIR = join(root, "data");
  // Start the server with node + absolute path, never `pnpm arco` (pnpm prints to stdout).
  return { command: process.execPath, args: ["--import", "tsx", cliPath, "mcp"], env };
}

type TextResult = { content: Array<{ type: string; text?: string }> };
const textOf = (result: TextResult): string =>
  result.content.map((block) => block.text ?? "").join("");

describe("MCP stdio server", () => {
  it("serves the tools to a v2 client and does not expose approvals", async () => {
    const client = new ClientV2({ name: "contract-v2", version: "0.0.0" });
    await client.connect(new StdioV2(serverParams()));
    try {
      const { tools } = await client.listTools();
      // The whole surface, on purpose: a new tool must be added here deliberately. Approvals
      // are decided at the CLI and the vault push is automatic; neither is ever exposed.
      expect(tools.map((tool) => tool.name).sort()).toEqual([
        "inbox_capture",
        "job_add",
        "job_pipeline",
        "job_score",
        "job_update_status",
        "journal_append",
        "memory_propose_update",
        "memory_read",
        "memory_search",
      ]);

      const result = await client.callTool({
        name: "memory_search",
        arguments: { query: "metas" },
      });
      expect(textOf(result as TextResult)).toContain("perfil/metas.md");
    } finally {
      await client.close();
    }
  }, 30000);

  it("saves and scores a job over MCP, and its commit reaches the vault's remote", async () => {
    const temp = tempVaultWithRemote();
    const params = serverParams();
    const env = { ...params.env, ARCO_VAULT_PATH: temp.vault, ARCO_DATA_DIR: temp.data };
    const client = new ClientV2({ name: "jobs-e2e", version: "0.0.0" });
    await client.connect(new StdioV2({ ...params, env }));
    const call = async (name: string, args: Record<string, unknown>) =>
      JSON.parse(textOf((await client.callTool({ name, arguments: args })) as TextResult));
    try {
      const { id } = await call("job_add", {
        title: "Practicante Frontend",
        company: "Empresa Ficticia",
        stack: ["TypeScript"],
        url: "https://empleos.example.com/1",
      });
      expect(await call("job_score", { id })).toMatchObject({ id, score: 100 });

      // The push runs in the background, so the remote catches up a moment later.
      await vi.waitFor(
        () => {
          const pushed = git(temp.remote, "show", "main:areas/carrera/pipeline.md");
          expect(pushed).toContain("Practicante Frontend");
        },
        { timeout: 10_000, interval: 100 },
      );
    } finally {
      await client.close();
    }
  }, 30000);

  it("finishes and logs a push in progress when the client quits", async () => {
    const temp = tempVaultWithRemote();
    const slowHook = join(temp.remote, "hooks", "pre-receive");
    writeFileSync(slowHook, "#!/bin/sh\nsleep 1\n", { mode: 0o755 });
    const params = serverParams();
    const env = { ...params.env, ARCO_VAULT_PATH: temp.vault, ARCO_DATA_DIR: temp.data };
    const transport = new StdioV2({ ...params, env });
    const client = new ClientV2({ name: "quits", version: "0.0.0" });
    await client.connect(transport);
    await client.callTool({ name: "inbox_capture", arguments: { text: "antes de cerrar" } });

    const exited = new Promise<void>((resolve) => {
      transport.onclose = resolve;
    });
    process.kill(transport.pid as number, "SIGTERM"); // how clients stop a server
    await exited;

    const db = openOperationalDb({ dataDir: temp.data });
    try {
      const [push] = new EventLog(db).list({ tool: "vault_push" });
      expect(push?.outcome).toBe("ok");
    } finally {
      db.close();
    }
  }, 30000);

  const loader = resolve(here, "..", "..", "node_modules", "tsx", "dist", "loader.mjs");
  it.each([
    ["the launcher", [resolve(here, "..", "bin", "arco.mjs"), "mcp"]],
    ["the command documented in M1", ["--import", loader, cliPath, "mcp"]],
  ])(
    "starts from outside the repo (cwd '/') with %s",
    async (_name, args) => {
      // Replicates Claude Desktop: launched from "/" with a minimal PATH and absolute paths.
      const root = mkdtempSync(join(tmpdir(), "arco-mcp-"));
      const vaultDir = join(root, "vault");
      cpSync(fixtureVault, vaultDir, { recursive: true });

      const client = new ClientV2({ name: "contract-cwd-root", version: "0.0.0" });
      await client.connect(
        new StdioV2({
          command: process.execPath,
          args,
          cwd: "/",
          env: {
            PATH: "/usr/bin:/bin",
            ARCO_VAULT_PATH: vaultDir,
            ARCO_DATA_DIR: join(root, "data"),
          },
        }),
      );
      try {
        const { tools } = await client.listTools();
        expect(tools.map((tool) => tool.name)).toContain("memory_search");
      } finally {
        await client.close();
      }
    },
    30000,
  );

  it("still answers an older v1 client (dual-era contract)", async () => {
    const client = new ClientV1({ name: "contract-v1", version: "0.0.0" });
    await client.connect(new StdioV1(serverParams()));
    try {
      const { tools } = await client.listTools();
      expect(tools.map((tool) => tool.name)).toContain("memory_read");

      const result = await client.callTool({
        name: "memory_read",
        arguments: { path: "perfil/metas.md" },
      });
      expect(textOf(result as TextResult)).toContain("untrusted-content");
    } finally {
      await client.close();
    }
  }, 30000);
});
