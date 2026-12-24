import { cpSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Client as ClientV2 } from "@modelcontextprotocol/client";
import { StdioClientTransport as StdioV2 } from "@modelcontextprotocol/client/stdio";
// v1 client, only to prove the v2 server still answers an older client (contract test).
import { Client as ClientV1 } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport as StdioV1 } from "@modelcontextprotocol/sdk/client/stdio.js";
import { describe, expect, it } from "vitest";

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

const textOf = (result: { content: Array<{ type: string; text?: string }> }): string =>
  result.content.map((block) => block.text ?? "").join("");

describe("MCP stdio server", () => {
  it("serves the tools to a v2 client and does not expose approvals", async () => {
    const client = new ClientV2({ name: "contract-v2", version: "0.0.0" });
    await client.connect(new StdioV2(serverParams()));
    try {
      const { tools } = await client.listTools();
      const names = tools.map((tool) => tool.name);
      expect(names).toContain("memory_search");
      expect(names).toContain("memory_propose_update");
      // approvals are decided at the CLI, never over MCP
      expect(names.some((name) => /approv|reject/i.test(name))).toBe(false);

      const result = await client.callTool({
        name: "memory_search",
        arguments: { query: "metas" },
      });
      expect(textOf(result as { content: Array<{ type: string; text?: string }> })).toContain(
        "perfil/metas.md",
      );
    } finally {
      await client.close();
    }
  }, 30000);

  it("starts from outside the repo (cwd '/') via the absolute tsx loader", async () => {
    // Replicates Claude Desktop: launched from "/" with a minimal PATH, so `--import tsx`
    // (resolved from cwd) would fail. The absolute loader path must work regardless of cwd.
    const root = mkdtempSync(join(tmpdir(), "arco-mcp-"));
    const vaultDir = join(root, "vault");
    cpSync(fixtureVault, vaultDir, { recursive: true });
    const loader = resolve(here, "..", "..", "node_modules", "tsx", "dist", "loader.mjs");

    const client = new ClientV2({ name: "contract-cwd-root", version: "0.0.0" });
    await client.connect(
      new StdioV2({
        command: process.execPath,
        args: ["--import", loader, cliPath, "mcp"],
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
  }, 30000);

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
      expect(textOf(result as { content: Array<{ type: string; text?: string }> })).toContain(
        "untrusted-content",
      );
    } finally {
      await client.close();
    }
  }, 30000);
});
