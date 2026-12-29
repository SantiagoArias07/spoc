/** Lowercase and without accents, for comparing text a person typed. */
export function fold(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/\p{M}+/gu, "")
    .toLowerCase()
    .trim();
}

/**
 * A filesystem-safe slug. Decomposes accents and drops the combining marks (so "Análisis"
 * becomes "analisis", not "ana-lisis"), lowercases, and collapses runs of other characters
 * into single hyphens.
 */
export function slugify(text: string): string {
  return fold(text)
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}
