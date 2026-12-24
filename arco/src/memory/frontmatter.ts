import { parse as parseYaml, stringify as stringifyYaml } from "yaml";
import { Frontmatter, type Note } from "./models";

/** Raw frontmatter split: `data` is null when the document has no frontmatter fence. */
export interface RawNoteParts {
  data: Record<string, unknown> | null;
  body: string;
}

// A leading `---` line, YAML up to the next `---` line, then the body.
const FRONTMATTER = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/;

/** Split a markdown document into its YAML frontmatter mapping and body. */
export function splitFrontmatter(raw: string): RawNoteParts {
  const match = FRONTMATTER.exec(raw);
  if (match?.index !== 0) {
    return { data: null, body: raw };
  }
  const parsed = parseYaml(match[1] ?? "") ?? {};
  if (typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("frontmatter must be a mapping");
  }
  return { data: parsed as Record<string, unknown>, body: raw.slice(match[0].length) };
}

/**
 * Parse a note into typed frontmatter + body. Throws when the document has no
 * frontmatter (e.g. folder READMEs) or when the frontmatter fails validation.
 * Callers that want to skip rather than fail should use {@link splitFrontmatter}.
 */
export function parseNote(raw: string, path = ""): Note {
  const { data, body } = splitFrontmatter(raw);
  if (data === null) {
    throw new Error("missing frontmatter");
  }
  const frontmatter = Frontmatter.parse(data);
  return { path, frontmatter, body, raw };
}

/** Serialize frontmatter + body back to markdown. Long lines are not folded, for stable diffs. */
export function serializeNote(frontmatter: Frontmatter, body: string): string {
  const yaml = stringifyYaml(frontmatter, { lineWidth: 0 }).trimEnd();
  return `---\n${yaml}\n---\n${body}`;
}
