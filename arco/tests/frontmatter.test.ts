import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parseNote, serializeNote, splitFrontmatter } from "../src/memory/frontmatter";
import { Frontmatter } from "../src/memory/models";

const here = dirname(fileURLToPath(import.meta.url));
const vault = join(here, "fixtures", "vault");

const read = (rel: string) => readFileSync(join(vault, rel), "utf8");

describe("splitFrontmatter", () => {
  it("returns null data for a file with no frontmatter", () => {
    const { data, body } = splitFrontmatter("# Just a readme\n\nno frontmatter here\n");
    expect(data).toBeNull();
    expect(body).toContain("Just a readme");
  });

  it("splits frontmatter from body", () => {
    const { data, body } = splitFrontmatter("---\ntype: note\ncreated: 2026-01-01\n---\n# Hi\n");
    expect(data).toMatchObject({ type: "note", created: "2026-01-01" });
    expect(body).toBe("# Hi\n");
  });
});

describe("parseNote", () => {
  it("parses a fixture note", () => {
    const note = parseNote(read("perfil/metas.md"), "perfil/metas.md");
    expect(note.frontmatter.type).toBe("goal");
    expect(note.frontmatter.created).toBe("2026-01-01");
    expect(note.frontmatter.tags).toEqual(["metas"]);
    expect(note.body).toContain("Este semestre");
  });

  it("rejects an unknown type", () => {
    expect(() => parseNote("---\ntype: bogus\ncreated: 2026-01-01\n---\n")).toThrow();
  });

  it("requires created for most types, naming the field", () => {
    const result = Frontmatter.safeParse({ type: "note" });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.some((issue) => issue.path.includes("created"))).toBe(true);
    }
  });

  it("allows a routine without created dates", () => {
    expect(() => parseNote(read("sistema/rutinas/revision-semanal.md"))).not.toThrow();
  });

  it("throws on a document without frontmatter", () => {
    expect(() => parseNote("# no frontmatter\n")).toThrow(/missing frontmatter/);
  });

  it("accepts every fixture note that has frontmatter", () => {
    // Folder READMEs have no frontmatter and are intentionally not notes.
    const notes = [
      "perfil/yo.md",
      "perfil/metas.md",
      "perfil/habilidades.md",
      "proyectos/demo-portfolio.md",
      "areas/escuela.md",
      "sistema/reglas-arco.md",
    ];
    for (const rel of notes) {
      expect(() => parseNote(read(rel), rel)).not.toThrow();
    }
  });
});

describe("serializeNote", () => {
  it("round-trips frontmatter and body", () => {
    const note = parseNote(read("proyectos/demo-portfolio.md"), "proyectos/demo-portfolio.md");
    const reparsed = parseNote(serializeNote(note.frontmatter, note.body), note.path);
    expect(reparsed.frontmatter).toEqual(note.frontmatter);
    expect(reparsed.body).toBe(note.body);
  });

  it("preserves unknown frontmatter keys", () => {
    const raw =
      "---\ntype: routine\ncreated: 2026-01-01\nschedule: '0 8 * * *'\nenabled: true\n---\nbody\n";
    const note = parseNote(raw);
    expect(note.frontmatter.schedule).toBe("0 8 * * *");
    const reparsed = parseNote(serializeNote(note.frontmatter, note.body));
    expect(reparsed.frontmatter.schedule).toBe("0 8 * * *");
    expect(reparsed.frontmatter.enabled).toBe(true);
  });
});
