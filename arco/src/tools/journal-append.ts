import { z } from "zod";
import { zonedParts } from "../core/time";
import type { Frontmatter } from "../memory/models";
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

    let frontmatter: Frontmatter;
    let body: string;
    if (await ctx.vault.exists(rel)) {
      const note = await ctx.vault.read(rel);
      frontmatter = note.frontmatter;
      body = `${note.body.trimEnd()}\n${line}\n`;
    } else {
      frontmatter = { type: "journal", created: date };
      body = `# ${date}\n\n${line}\n`;
    }

    const result = await ctx.vault.writeNote(rel, frontmatter, body, `journal: ${date}`);
    await ctx.index.indexOne(rel);
    return { path: rel, commit: result.commit };
  },
);
