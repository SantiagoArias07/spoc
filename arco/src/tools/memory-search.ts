import { z } from "zod";
import { defineTool } from "./registry";
import { UNTRUSTED_PREAMBLE } from "./untrusted";

export const memorySearch = defineTool(
  {
    name: "memory_search",
    title: "Search memory",
    description: "Full-text search over the vault. Returns matching notes with short snippets.",
    tier: "T0",
    input: z.object({
      query: z.string().min(1).describe("Free-text search query"),
      limit: z.number().int().positive().max(50).optional().describe("Max results (default 10)"),
    }),
    output: z.object({
      untrusted: z.literal(true),
      note: z.string(),
      results: z.array(
        z.object({
          path: z.string(),
          title: z.string(),
          snippet: z.string(),
          valid: z.boolean(),
        }),
      ),
    }),
  },
  async (input, ctx) => {
    await ctx.index.syncIncremental(); // keep results fresh even if `arco index` was never run
    return {
      untrusted: true as const,
      note: UNTRUSTED_PREAMBLE,
      results: ctx.index.search(input.query, input.limit ?? 10),
    };
  },
);
