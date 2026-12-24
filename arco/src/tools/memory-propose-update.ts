import { z } from "zod";
import { parseNote } from "../memory/frontmatter";
import { contentHash } from "../memory/vault";
import { defineTool } from "./registry";

const Action = z.object({
  path: z.string(),
  newContent: z.string(),
  baseHash: z.string(),
  message: z.string(),
});

/** A readable, line-level view of what the proposal changes. */
function summarizeChange(path: string, before: string, after: string): string {
  const a = before.split("\n");
  const b = after.split("\n");
  const inAfter = new Set(b);
  const inBefore = new Set(a);
  const removed = a.filter((line) => !inAfter.has(line));
  const added = b.filter((line) => !inBefore.has(line));
  const out = [`~ ${path} (${a.length} → ${b.length} lines)`];
  for (const line of removed.slice(0, 30)) out.push(`- ${line}`);
  for (const line of added.slice(0, 30)) out.push(`+ ${line}`);
  return out.join("\n");
}

export const memoryProposeUpdate = defineTool(
  {
    name: "memory_propose_update",
    title: "Propose a memory change",
    description:
      "Propose replacing a curated note's full content. Stores the change as a pending approval; " +
      "nothing is written until Santiago approves it from the CLI.",
    tier: "T2",
    input: z.object({
      path: z.string().min(1).describe("Vault-relative path of the note to change"),
      newContent: z
        .string()
        .min(1)
        .describe("The full new markdown for the note (frontmatter + body)"),
      message: z.string().optional().describe("Commit message"),
    }),
    output: z.object({ path: z.string(), commit: z.string() }),
  },
  {
    async prepare(input, ctx) {
      const before = await ctx.vault.readRaw(input.path); // throws if the note is missing
      parseNote(input.newContent, input.path); // reject invalid frontmatter before queuing
      const action = {
        path: input.path,
        newContent: input.newContent,
        baseHash: contentHash(before),
        message: input.message ?? `update ${input.path}`,
      };
      return { summary: summarizeChange(input.path, before, input.newContent), action };
    },
    async apply(action, ctx) {
      const change = Action.parse(action);
      const current = await ctx.vault.readRaw(change.path);
      if (contentHash(current) !== change.baseHash) {
        throw new Error(`note changed since the proposal; re-propose ${change.path}`);
      }
      const result = await ctx.vault.writeRaw(change.path, change.newContent, change.message);
      await ctx.index.indexOne(change.path);
      return { path: change.path, commit: result.commit };
    },
  },
);
