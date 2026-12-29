import { z } from "zod";
import { zonedParts } from "../core/time";
import { parseNote, serializeNote } from "../memory/frontmatter";
import { defineTool } from "./registry";

export const journalAppend = defineTool(
  {
    name: "journal_append",
    title: "Append to today's journal",
    description: "Append a timestamped line to today's diary note, creating it if needed.",
    tier: "T1",
    input: z.object({ text: z.string().min(1).describe("What to log") }),
    output: z.object({ path: z.string(), commit: z.string() }),
  },
  async (input, ctx) => {
    const { date, year, hm } = zonedParts(new Date(), ctx.config.timezone);
    const rel = `${ctx.vault.layout.journal}/${year}/${date}.md`;
    const line = `- ${hm} ${input.text}`;

    const append = (current: string | null): string => {
      if (current === null) {
        return serializeNote({ type: "journal", created: date }, `# ${date}\n\n${line}\n`);
      }
      const { frontmatter, body } = parseNote(current, rel);
      return serializeNote(frontmatter, `${body.trimEnd()}\n${line}\n`);
    };
    const result = await ctx.vault.update(rel, append, `journal: ${date}`);
    await ctx.index.indexOne(rel);
    return { path: rel, commit: result.commit };
  },
);
