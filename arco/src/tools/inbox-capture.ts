import { z } from "zod";
import { defineTool } from "./registry";

const slugify = (text: string): string =>
  text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);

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
    const now = new Date();
    const stamp = now.toISOString().slice(0, 19).replace(/[:T]/g, "-");
    const slug = slugify(input.title ?? input.text) || "nota";
    const rel = `${ctx.vault.layout.inbox}/${stamp}-${slug}.md`;
    const body = `${input.title ? `# ${input.title}\n\n` : ""}${input.text}\n`;
    const result = await ctx.vault.writeNote(
      rel,
      { type: "note", created: now.toISOString().slice(0, 10) },
      body,
      `inbox: ${slug}`,
    );
    await ctx.index.indexOne(rel);
    return { path: rel, commit: result.commit };
  },
);
