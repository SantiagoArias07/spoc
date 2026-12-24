import { McpServer } from "@modelcontextprotocol/server";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
// Importing the barrel registers every tool via defineTool.
import { listTools, type ToolContext } from "../tools/index";

/**
 * Build an MCP server exposing ARCO's registered tools. Only the tools are exposed —
 * approvals are decided at the local CLI, never over MCP — and every call still goes
 * through `invoke` (policy + events). Vault content is already wrapped untrusted by the tools.
 */
export function buildServer(ctx: ToolContext, version: string): McpServer {
  const server = new McpServer({ name: "arco", version });

  for (const tool of listTools()) {
    server.registerTool(
      tool.spec.name,
      {
        title: tool.spec.title,
        description: tool.spec.description,
        inputSchema: tool.spec.input,
        annotations: {
          readOnlyHint: tool.spec.tier === "T0",
          destructiveHint: tool.spec.tier === "T2" || tool.spec.tier === "T3",
        },
      },
      async (args: unknown) => {
        const result = await tool.invoke(args, ctx);
        if (result.kind === "ok") {
          return { content: [{ type: "text", text: JSON.stringify(result.output) }] };
        }
        if (result.kind === "pending_approval") {
          return {
            content: [
              { type: "text", text: `PENDING APPROVAL #${result.approvalId}\n${result.summary}` },
            ],
          };
        }
        return { isError: true, content: [{ type: "text", text: result.message }] };
      },
    );
  }

  return server;
}

/**
 * Serve ARCO over stdio. serveStdio negotiates the protocol era per client, so one server
 * answers both old (v1) and new (v2) MCP clients. stdout is the JSON-RPC channel; all logging
 * must go to stderr.
 */
export function startStdioServer(ctx: ToolContext, version: string): void {
  serveStdio(() => buildServer(ctx, version));
}
