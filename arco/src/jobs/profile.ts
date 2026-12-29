import { fold } from "../core/text";
import { splitFrontmatter } from "../memory/frontmatter";
import type { Vault } from "../memory/vault";
import type { Modality, Seniority } from "./models";

export interface Skill {
  name: string;
  /** 1 básico · 2 lo uso · 3 sólido · 4 avanzado · 5 experto; null when not rated. */
  level: number | null;
}

/** What Santiago looks for: the optional `job_search` block of `perfil/metas.md`. */
export interface Preferences {
  roles: string[];
  modalities: Modality[];
  locations: string[];
  seniority: Seniority[];
}

/** What a posting is compared against. Notes are edited by hand, so reading them is lenient. */
export interface Profile {
  skills: Skill[];
  learning: string[];
  preferences: Preferences | null;
  /** Problems worth telling Santiago about, in Spanish. They never stop the score. */
  warnings: string[];
}

const LEVEL_WORDS = new Map([
  ["basico", 1],
  ["principiante", 1],
  ["lo uso", 2],
  ["intermedio", 3],
  ["solido", 3],
  ["avanzado", 4],
  ["experto", 5],
]);

const MODALITY_WORDS = new Map<string, Modality>([
  ["remoto", "remoto"],
  ["remote", "remoto"],
  ["hibrido", "híbrido"],
  ["hybrid", "híbrido"],
  ["presencial", "presencial"],
  ["onsite", "presencial"],
]);

const SENIORITY_WORDS = new Map<string, Seniority>([
  ["practicante", "practicante"],
  ["practicas", "practicante"],
  ["becario", "practicante"],
  ["intern", "practicante"],
  ["internship", "practicante"],
  ["trainee", "practicante"],
  ["junior", "junior"],
  ["jr", "junior"],
  ["semisenior", "semi-senior"],
  ["mid", "semi-senior"],
  ["senior", "senior"],
  ["sr", "senior"],
]);

const PREFERENCE_KEYS = ["roles", "modalities", "locations", "seniority"];

/** A level as written by hand: `3`, `"3 sólido"`, `"3/5"` or a word from the scale. */
export function parseLevel(value: unknown): number | null {
  if (typeof value !== "number" && typeof value !== "string") return null;
  const text = fold(String(value));
  const digit = /^([1-5])(?:\/5)?(?:$|[\s·:(-])/.exec(text)?.[1];
  return digit ? Number(digit) : (LEVEL_WORDS.get(text) ?? null);
}

/** The text of a filled-in field, or null for blanks and the template's TODO. */
function filled(value: unknown): string | null {
  const text = typeof value === "string" ? value.trim() : "";
  return text === "" || text === "TODO" ? null : text;
}

/** A field that may hold one value or a list of them. */
function filledList(value: unknown): string[] {
  return (Array.isArray(value) ? value : [value]).flatMap((item) => filled(item) ?? []);
}

/** The `skills` list: `{ name, level }` entries or plain names. */
export function parseSkills(value: unknown): Skill[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry: unknown) => {
    const fields = typeof entry === "string" ? { name: entry } : (entry ?? {});
    const { name, level } = fields as { name?: unknown; level?: unknown };
    const text = filled(name);
    return text ? [{ name: text, level: parseLevel(level) }] : [];
  });
}

/** The `job_search` block. `unknown` lists what was written there but not understood. */
export function parsePreferences(block: unknown): {
  preferences: Preferences | null;
  unknown: string[];
} {
  if (!block || typeof block !== "object" || Array.isArray(block)) {
    return { preferences: null, unknown: [] };
  }
  const fields = block as Record<string, unknown>;
  const unknown = Object.keys(fields).filter((key) => !PREFERENCE_KEYS.includes(key));
  const translate = <T>(value: unknown, words: Map<string, T>): T[] =>
    filledList(value).flatMap((item) => {
      const known = words.get(fold(item).replace(/[\s.-]+/g, ""));
      if (known === undefined) unknown.push(item);
      return known ?? [];
    });

  const preferences: Preferences = {
    roles: filledList(fields.roles),
    modalities: translate(fields.modalities, MODALITY_WORDS),
    locations: filledList(fields.locations),
    seniority: translate(fields.seniority, SENIORITY_WORDS),
  };
  const empty = Object.values(preferences).every((list) => list.length === 0);
  return { preferences: empty ? null : preferences, unknown };
}

/** Read `perfil/habilidades.md` and `perfil/metas.md`. Never throws: problems become warnings. */
export async function loadProfile(vault: Vault): Promise<Profile> {
  const warnings: string[] = [];
  const readFrontmatter = async (file: string): Promise<Record<string, unknown>> => {
    const path = `${vault.layout.profile}/${file}`;
    if (!(await vault.exists(path))) {
      warnings.push(`No existe ${path}.`);
      return {};
    }
    try {
      // Only the frontmatter has to parse: a note with, say, no `created` still has its skills.
      const { data } = splitFrontmatter(await vault.readRaw(path));
      if (data) return data;
      warnings.push(`${path} no tiene frontmatter.`);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      warnings.push(`No pude leer ${path}: ${message.split("\n")[0]}`);
    }
    return {};
  };

  const skillsNote = await readFrontmatter("habilidades.md");
  const goalsNote = await readFrontmatter("metas.md");
  const { preferences, unknown } = parsePreferences(goalsNote.job_search);
  if (unknown.length > 0) {
    warnings.push(`No entendí esto en job_search de metas.md: ${unknown.join(", ")}.`);
  }
  return {
    skills: parseSkills(skillsNote.skills),
    learning: filledList(skillsNote.learning),
    preferences,
    warnings,
  };
}
