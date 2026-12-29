import { z } from "zod";
import { slugify } from "../core/text";
import { zonedParts } from "../core/time";
import { serializeNote } from "../memory/frontmatter";
import type { Vault } from "../memory/vault";
import { defineTool } from "./registry";

const NAME_TAKEN = new Error("there is already a note with this name");

/** Write a new note without ever overwriting: if the name is taken, try -2, -3, … */
async function createNote(
  vault: Vault,
  base: string,
  content: string,
  message: string,
): Promise<{ path: string; commit: string }> {
  const create = (current: string | null): string => {
    if (current !== null) throw NAME_TAKEN;
    return content;
  };
  for (let n = 1; ; n++) {
    const path = n === 1 ? `${base}.md` : `${base}-${n}.md`;
    try {
      const { commit } = await vault.update(path, create, message);
      return { path, commit };
    } catch (error) {
      if (error !== NAME_TAKEN) throw error;
    }
  }
}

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
    const body = `${input.title ? `# ${input.title}\n\n` : ""}${input.text}\n`;
    const content = serializeNote({ type: "note", created: date }, body);
    const saved = await createNote(ctx.vault, base, content, `inbox: ${slug}`);
    await ctx.index.indexOne(saved.path);
    return saved;
  },
);
