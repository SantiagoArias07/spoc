import { describe, expect, it } from "vitest";
import { unifiedDiff } from "../src/memory/diff";

const ESC = String.fromCharCode(27); // the ESC control byte, kept out of the source as text

describe("unifiedDiff", () => {
  it("shows a line moved between sections (a set diff would miss it)", () => {
    const before = [
      "## Lo que puedes hacer sin preguntar",
      "- Guardar notas en el inbox.",
      "",
      "## Lo que necesita mi permiso",
      "- Mandar cualquier cosa a otra persona o publicarla.",
      "- Borrar notas.",
    ].join("\n");
    const after = [
      "## Lo que puedes hacer sin preguntar",
      "- Guardar notas en el inbox.",
      "- Mandar cualquier cosa a otra persona o publicarla.",
      "",
      "## Lo que necesita mi permiso",
      "- Borrar notas.",
    ].join("\n");

    const out = unifiedDiff(before, after);
    // The moved line appears as both a removal and an addition — a set-based diff showed neither.
    expect(out).toContain("+ - Mandar cualquier cosa a otra persona o publicarla.");
    expect(out).toContain("- - Mandar cualquier cosa a otra persona o publicarla.");
  });

  it("does not silently truncate: a change past line 30 still shows", () => {
    const before = Array.from({ length: 40 }, (_, i) => `a${i + 1}`).join("\n");
    const after = Array.from({ length: 40 }, (_, i) => `b${i + 1}`).join("\n");
    const out = unifiedDiff(before, after);
    expect(out).toContain("b35"); // the 35th change must be visible
  });

  it("escapes terminal control characters so they cannot hide lines", () => {
    const before = "hola\nmundo";
    const after = `hola\n${ESC}[1A${ESC}[2K borrado\nmundo`;
    const out = unifiedDiff(before, after);
    expect(out).not.toContain(ESC); // no raw ESC byte survives
    expect(out).toContain("\\x1b"); // shown as a visible escape instead
  });
});
