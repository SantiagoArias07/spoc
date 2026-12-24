/**
 * A filesystem-safe slug. Decomposes accents and drops the combining marks (so "Análisis"
 * becomes "analisis", not "ana-lisis"), lowercases, and collapses runs of other characters
 * into single hyphens.
 */
export function slugify(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/\p{M}+/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}
