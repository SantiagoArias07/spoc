import { describe, expect, it } from "vitest";
import { type Job, JobInput } from "../src/jobs/models";
import { rankJobs, renderSummary, type ScoredJob } from "../src/jobs/summary";

const scored = (fields: Partial<Job>, score: number | null = 50): ScoredJob => ({
  job: {
    ...JobInput.parse({ title: "Dev", company: "X", ...fields }),
    id: 1,
    status: "guardada",
    createdAt: "2026-12-01T12:00:00.000Z",
    statusChangedAt: "2026-12-01T12:00:00.000Z",
    ...fields,
  } as Job,
  score,
});

const rows = (markdown: string): string[] =>
  markdown.split("\n").filter((line) => /^\| \d/.test(line));

describe("rankJobs", () => {
  it("puts what needs attention first, then the best score", () => {
    const ranked = rankJobs([
      scored({ id: 1, status: "guardada" }, 40),
      scored({ id: 2, status: "rechazo" }, 99),
      scored({ id: 3, status: "guardada" }, 90),
      scored({ id: 4, status: "oferta" }, 10),
      scored({ id: 5, status: "aplicada" }, 60),
      scored({ id: 6, status: "guardada" }, null),
      scored({ id: 7, status: "entrevista" }, 50),
      scored({ id: 8, status: "descartada" }, 99),
    ]);
    expect(ranked.map(({ job }) => job.id)).toEqual([4, 7, 5, 3, 1, 6, 2, 8]);
  });
});

describe("renderSummary", () => {
  it("shows each job on one row, with open and closed ones apart", () => {
    const markdown = renderSummary(
      [
        scored(
          {
            id: 7,
            title: "Practicante Frontend",
            company: "Empresa Ficticia",
            status: "aplicada",
            modality: "híbrido",
            location: "Mérida",
            salary: { min: 12000, max: 15000, currency: "MXN", period: "mensual" },
            url: "https://example.com/vacantes/7",
          },
          82,
        ),
        scored({ id: 3, status: "rechazo" }, null),
      ],
      { timezone: "America/Mexico_City", warnings: [] },
    );
    expect(rows(markdown)).toEqual([
      "| 7 | 82 | Practicante Frontend | Empresa Ficticia | aplicada | 2026-12-01 | híbrido · Mérida | 12,000 a 15,000 MXN mensual | [ver](<https://example.com/vacantes/7>) |",
      "| 3 | — | Dev | X | rechazo | 2026-12-01 | — | — | — |",
    ]);
    expect(markdown.indexOf("## Activas (1)")).toBeLessThan(markdown.indexOf("| 7 |"));
    expect(markdown.indexOf("## Cerradas (1)")).toBeGreaterThan(markdown.indexOf("| 7 |"));
  });

  it("uses the configured timezone for dates", () => {
    const late = scored({ statusChangedAt: "2026-12-02T03:00:00.000Z" }); // still Dec 1 in Mexico
    expect(renderSummary([late], { timezone: "America/Mexico_City", warnings: [] })).toContain(
      "| 2026-12-01 |",
    );
  });

  it("a hostile posting cannot leave its cell, load images or hide other rows", () => {
    const hostile = scored({
      title: 'Dev | 100 | <img src="https://evil.example/x.png"> ![](https://evil.example/y)',
      company: "[[perfil/metas]] `=dv.io.load()` %%oculta",
      location: "**MID** \\| ~~x~~ $x$",
      url: "https://evil.example/a|b?c=<x>&d=)>",
    });
    const markdown = renderSummary([hostile, scored({ id: 2, title: "Otra" })], {
      timezone: "UTC",
      warnings: [],
    });
    const [row] = rows(markdown);
    expect(rows(markdown)).toHaveLength(2);
    // Cells are split by unescaped pipes only: 9 columns, 10 separators.
    expect(row?.match(/(?<!\\)(?:\\\\)*\|/g)).toHaveLength(10);
    expect(row).not.toMatch(/(?<!\\)<img/);
    expect(row).not.toMatch(/(?<!\\)\[\[/);
    expect(row).not.toMatch(/(?<!\\)`/);
    expect(row).not.toContain("%%");
    // The only live link is ours, and its address stays inside the angle brackets.
    expect(row?.match(/\]\(</g)).toHaveLength(1);
    expect(row).toMatch(/\[ver\]\(<https:\/\/evil\.example\/a%7Cb\?c=%3Cx%3E&d=\)%3E>\) \|$/);
  });

  it("a bare URL cannot swallow the escape of what follows it", () => {
    // Renderers turn `https://x\\` into a link, backslash included, and leave the `<` alive.
    const title =
      'Dev https://evil.example/a<img src="https://evil.example/x.png"> www.evil.example me@evil.example';
    const [row] = rows(renderSummary([scored({ title })], { timezone: "UTC", warnings: [] }));
    expect(row).not.toMatch(/https?:\/\/|www\.|me@/);
  });

  it("text cannot become a tag, an entity, a comment or a Dataview field", () => {
    const title = "C# #urgente &#x202E; 100%% (estado:: oferta) ==x==";
    const [row] = rows(renderSummary([scored({ title })], { timezone: "UTC", warnings: [] }));
    expect(row).toContain(
      "| C\\# \\#urgente \\&\\#x202E; 100\\%\\% (estado\\:\\: oferta) \\=\\=x\\=\\= |",
    );
  });

  it("the link always closes, whatever the address has", () => {
    const url =
      "https://evil.example/?q=![](https://evil.example/p.png)[[perfil/metas]]%%(estado::oferta)`$\\";
    const [row] = rows(renderSummary([scored({ url })], { timezone: "UTC", warnings: [] }));
    expect(row).toContain(
      "| [ver](<https://evil.example/?q=!%5B%5D(https://evil.example/p.png)%5B%5Bperfil/metas%5D%5D%25%25(estado%3A:oferta)%60%24%5C>) |",
    );
  });

  it("explains scores it could not calculate", () => {
    const markdown = renderSummary([scored({}, null)], {
      timezone: "UTC",
      warnings: ["No existe perfil/habilidades.md."],
    });
    expect(markdown).toContain("No existe perfil/habilidades.md.");
  });

  it("says so when there is nothing yet", () => {
    expect(renderSummary([], { timezone: "UTC", warnings: [] })).toContain("Sin vacantes");
  });
});
