import { z } from "zod";

/** Note `type` values (see docs/VAULT.md frontmatter spec). */
export const NoteType = z.enum([
  "profile",
  "goal",
  "project",
  "area",
  "person",
  "journal",
  "decision",
  "resource",
  "note",
  "routine",
]);
export type NoteType = z.infer<typeof NoteType>;

/** Lifecycle status, only on note types where it applies. */
export const NoteStatus = z.enum(["active", "paused", "done"]);
export type NoteStatus = z.infer<typeof NoteStatus>;

/**
 * An ISO date: `YYYY-MM-DD` (what the vault uses) or a full ISO datetime.
 * Some yaml inputs come back as a `Date`; normalize to the date part so the
 * schema accepts it and git diffs stay string-stable.
 */
const IsoDate = z.preprocess(
  (value) => (value instanceof Date ? value.toISOString().slice(0, 10) : value),
  z.string().regex(/^\d{4}-\d{2}-\d{2}(T[\d:.+Z-]*)?$/, "expected an ISO date (YYYY-MM-DD)"),
);

/**
 * Frontmatter schema. Known keys are typed and validated; any extra keys
 * (e.g. a routine's `schedule`/`tools`) pass through untouched so that reading
 * and rewriting a note never drops data. `created` is required for every type
 * except `routine`, whose dates come from its schedule, not a creation date.
 */
export const Frontmatter = z
  .object({
    type: NoteType,
    status: NoteStatus.optional(),
    created: IsoDate.optional(),
    updated: IsoDate.optional(),
    tags: z.array(z.string()).optional(),
    aliases: z.array(z.string()).optional(),
    generated: z.boolean().optional(),
  })
  .catchall(z.unknown())
  .refine((fm) => fm.type === "routine" || fm.created !== undefined, {
    path: ["created"],
    message: "created is required (ISO date) unless type is routine",
  });
export type Frontmatter = z.infer<typeof Frontmatter>;

/** A parsed vault note. `raw` is the original text, kept for hashing and faithful rewrites. */
export interface Note {
  /** Vault-relative POSIX path, e.g. `perfil/metas.md`. */
  path: string;
  frontmatter: Frontmatter;
  body: string;
  raw: string;
}

/** Configurable folder names inside the vault (see docs/VAULT.md). */
export interface VaultLayout {
  inbox: string;
  profile: string;
  projects: string;
  areas: string;
  people: string;
  journal: string;
  decisions: string;
  resources: string;
  system: string;
  /** Subfolder under `system` holding templates; never indexed or treated as memory. */
  templatesSubdir: string;
}

export const DEFAULT_LAYOUT: VaultLayout = {
  inbox: "00-inbox",
  profile: "perfil",
  projects: "proyectos",
  areas: "areas",
  people: "personas",
  journal: "diario",
  decisions: "decisiones",
  resources: "recursos",
  system: "sistema",
  templatesSubdir: "plantillas",
};

/** Tags as an array, treating an absent list as empty. */
export function noteTags(note: Note): string[] {
  return note.frontmatter.tags ?? [];
}
