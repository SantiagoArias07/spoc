import { z } from "zod";
import { unifiedDiff } from "../memory/diff";
import { parseNote } from "../memory/frontmatter";
import { contentHash } from "../memory/vault";
import { defineTool } from "./registry";

const Action = z.object({
  path: z.string(),
  newContent: z.string(),
  baseHash: z.string(),
  message: z.string(),
});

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
      const summary = `~ ${input.path}\n${unifiedDiff(before, input.newContent)}`;
      return { summary, action };
    },
    async apply(action, ctx) {
      const change = Action.parse(action);
      const replace = (current: string | null): string => {
        if (current === null || contentHash(current) !== change.baseHash) {
          throw new Error(`note changed since the proposal; re-propose ${change.path}`);
        }
        return change.newContent;
      };
      const result = await ctx.vault.update(change.path, replace, change.message);
      await ctx.index.indexOne(change.path);
      return { path: change.path, commit: result.commit };
    },
  },
);
