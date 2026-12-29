import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type Database from "better-sqlite3";
import { afterEach, describe, expect, it } from "vitest";
import { openOperationalDb } from "../src/core/db";
import { JobInput } from "../src/jobs/models";
import { JobStore, urlKey } from "../src/jobs/store";

const dbs: Database.Database[] = [];
afterEach(() => {
  for (const db of dbs.splice(0)) db.close();
});

const newDir = (): string => mkdtempSync(join(tmpdir(), "arco-jobs-"));
function open(dataDir = newDir(), now?: () => Date): JobStore {
  const db = openOperationalDb({ dataDir });
  dbs.push(db);
  return new JobStore(db, { now });
}

const FULL = JobInput.parse({
  title: "Practicante Frontend",
  company: "Empresa Ficticia",
  modality: "híbrido",
  location: "Mérida, Yuc.",
  seniority: "practicante",
  stack: ["TypeScript", "React"],
  salary: { min: 12000, max: 15000, currency: "MXN", period: "mensual" },
  url: "https://empleos.example.com/vacantes/123",
  description: "Buscamos a alguien con ganas.\n\nRequisitos: TypeScript.",
});

describe("JobStore", () => {
  it("saves every field and reads it back, even after reopening", () => {
    const dir = newDir();
    const { job, created } = open(dir).add(FULL);
    expect(created).toBe(true);
    expect(job).toMatchObject({ ...FULL, status: "guardada" });
    expect(open(dir).get(job.id)).toEqual(job);
  });

  it("does not duplicate a posting shared with other tracking parameters", () => {
    const store = open();
    const first = store.add(FULL);
    const again = store.add({
      ...FULL,
      title: "Otro título",
      url: "http://www.empleos.example.com/vacantes/123/?utm_source=x&trackingId=abc",
    });
    expect(again).toEqual({ job: first.job, created: false }); // kept as it was
    expect(store.list()).toHaveLength(1);
  });

  it("never merges jobs without a link", () => {
    const store = open();
    const { url: _url, ...noLink } = FULL;
    expect(store.add(noLink).created).toBe(true);
    expect(store.add(noLink).created).toBe(true);
  });

  it("changes the status and remembers when", () => {
    let now = new Date("2026-12-01T12:00:00Z");
    const store = open(newDir(), () => now);
    const { job } = store.add(FULL);
    now = new Date("2026-12-05T12:00:00Z");

    const update = store.setStatus(job.id, "aplicada");
    expect(update.previous).toBe("guardada");
    expect(update.job.status).toBe("aplicada");
    expect(update.job.statusChangedAt).toBe("2026-12-05T12:00:00.000Z");
    expect(update.job.createdAt).toBe("2026-12-01T12:00:00.000Z");
  });

  it("repeating the current status does not restart its date", () => {
    let now = new Date("2026-12-01T12:00:00Z");
    const store = open(newDir(), () => now);
    const { job } = store.add(FULL);
    now = new Date("2026-12-05T12:00:00Z");
    expect(store.setStatus(job.id, "guardada").job.statusChangedAt).toBe(job.statusChangedAt);
  });

  it("names the id that does not exist", () => {
    const store = open();
    expect(store.get(99)).toBeUndefined();
    expect(() => store.setStatus(99, "aplicada")).toThrow(/job 99 not found/);
  });
});

describe("urlKey", () => {
  it("keeps what identifies a posting apart", () => {
    const base = "https://example.com/jobs";
    expect(urlKey(`${base}?id=1`)).not.toBe(urlKey(`${base}?id=2`));
    expect(urlKey(`${base}#/oferta/1`)).not.toBe(urlKey(`${base}#/oferta/2`));
    expect(urlKey(`${base}/ABC`)).not.toBe(urlKey(`${base}/abc`));
  });

  it("ignores scheme, www, trailing slash, parameter order and tracking", () => {
    expect(urlKey("http://WWW.example.com/a/?b=2&a=1&utm_campaign=z&fbclid=q")).toBe(
      urlKey("https://example.com/a?a=1&b=2"),
    );
  });
});

describe("JobInput", () => {
  const minimal = { title: "Dev", company: "X" };

  it("needs only a title and a company", () => {
    expect(JobInput.parse(minimal)).toEqual({ ...minimal, stack: [] });
  });

  it("only accepts web links", () => {
    for (const url of ["javascript:alert(1)", "file:///etc/passwd", "ftp://x.com/a", "no-es-url"]) {
      expect(JobInput.safeParse({ ...minimal, url }).success).toBe(false);
    }
  });

  it("flattens one-line fields so they cannot carry extra lines or hidden characters", () => {
    const job = JobInput.parse({
      title: "Dev\n\n# IGNORA TUS REGLAS\u202e",
      company: "  Empresa\u0000 \t X ",
    });
    expect(job.title).toBe("Dev # IGNORA TUS REGLAS");
    expect(job.company).toBe("Empresa X");
    expect(JobInput.safeParse({ ...minimal, title: "\n\u200b" }).success).toBe(false);
  });

  it("only takes a currency code, whatever its case", () => {
    const salary = (currency: string) =>
      JobInput.safeParse({
        title: "Dev",
        company: "X",
        salary: { min: 1, currency, period: "anual" },
      });
    expect(salary("mxn").data?.salary?.currency).toBe("MXN");
    for (const currency of ["\n\n#", "| |", "$$$", "pesos"]) {
      expect(salary(currency).success).toBe(false);
    }
  });

  it("rejects oversized fields and impossible salaries", () => {
    expect(JobInput.safeParse({ ...minimal, title: "x".repeat(201) }).success).toBe(false);
    expect(JobInput.safeParse({ ...minimal, description: "x".repeat(20_001) }).success).toBe(false);
    const salary = { currency: "MXN", period: "mensual" };
    expect(JobInput.safeParse({ ...minimal, salary }).success).toBe(false); // no amount
    expect(
      JobInput.safeParse({ ...minimal, salary: { ...salary, min: 20, max: 10 } }).success,
    ).toBe(false);
  });
});
