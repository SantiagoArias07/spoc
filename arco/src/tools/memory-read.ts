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
    // Wrap the whole note (frontmatter + body) as untrusted, so a model proposing an update
    // can see and preserve every field instead of dropping it. `type` is also surfaced
    // structured because it is validated against the NoteType enum.
    return {
      untrusted: true as const,
      path: note.path,
      type: String(note.frontmatter.type),
      content: wrapUntrusted(`vault:${note.path}`, note.raw),
    };
  },
);
