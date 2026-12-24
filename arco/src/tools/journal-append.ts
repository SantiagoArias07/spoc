import { z } from "zod";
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
    const now = new Date();
    const date = now.toISOString().slice(0, 10);
    const year = date.slice(0, 4);
    const rel = `${ctx.vault.layout.journal}/${year}/${date}.md`;
    const time = new Intl.DateTimeFormat("en-GB", {
      timeZone: ctx.config.timezone,
      hour: "2-digit",
      minute: "2-digit",
    }).format(now);
    const line = `- ${time} ${input.text}`;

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
