import { z } from "zod";
import { slugify } from "../core/text";
import { zonedParts } from "../core/time";
import { defineTool } from "./registry";

export const inboxCapture = defineTool(
  {
    name: "inbox_capture",
    title: "Capture to inbox",
    description: "Write a quick note to 00-inbox with an ARCO commit. Keep the user's own words.",
    tier: "T1",
    input: z.object({
      text: z.string().min(1).describe("The note content, in the user's words"),
      title: z.string().optional().describe("Optional short title"),
    }),
    output: z.object({ path: z.string(), commit: z.string() }),
  },
  async (input, ctx) => {
    const { date, hhmm } = zonedParts(new Date(), ctx.config.timezone);
    const slug = slugify(input.title ?? input.text) || "nota";
    const base = `${ctx.vault.layout.inbox}/${date}-${hhmm}-${slug}`;
    // Never overwrite: if this name is taken, try -2, -3, …
    let rel = `${base}.md`;
    for (let n = 2; await ctx.vault.exists(rel); n++) {
      rel = `${base}-${n}.md`;
    }
    const body = `${input.title ? `# ${input.title}\n\n` : ""}${input.text}\n`;
    const result = await ctx.vault.writeNote(
      rel,
      { type: "note", created: date },
      body,
      `inbox: ${slug}`,
    );
    await ctx.index.indexOne(rel);
    return { path: rel, commit: result.commit };
  },
);
