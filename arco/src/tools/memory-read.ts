import { z } from "zod";
import { defineTool } from "./registry";
import { wrapUntrusted } from "./untrusted";

export const memoryRead = defineTool(
  {
    name: "memory_read",
    title: "Read a note",
    description: "Read one note from the vault by path. The body is returned as untrusted data.",
    tier: "T0",
    input: z.object({
      path: z.string().min(1).describe("Vault-relative path, e.g. perfil/metas.md"),
    }),
    output: z.object({
      untrusted: z.literal(true),
      path: z.string(),
      type: z.string(),
      content: z.string(),
    }),
  },
  async (input, ctx) => {
    const note = await ctx.vault.read(input.path);
    // Only the note body is free-form, so only it is wrapped as untrusted. `type` is safe
    // to surface unwrapped because it is validated against the NoteType enum. Any
    // free-text frontmatter field (title, tags, aliases) must be wrapped if ever exposed.
    return {
      untrusted: true as const,
      path: note.path,
      type: String(note.frontmatter.type),
      content: wrapUntrusted(`vault:${note.path}`, note.body),
    };
  },
);
