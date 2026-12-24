import { describe, expect, it } from "vitest";
import { slugify } from "../src/core/text";

describe("slugify", () => {
  it("strips accents instead of splitting on them", () => {
    expect(slugify("Análisis")).toBe("analisis");
    expect(slugify("Análisis de datos")).toBe("analisis-de-datos");
  });

  it("lowercases and hyphenates non-alphanumerics", () => {
    expect(slugify("Hola Mundo!")).toBe("hola-mundo");
  });
});
