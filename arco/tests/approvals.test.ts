import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { Approvals } from "../src/core/approvals";
import { openOperationalDb } from "../src/core/db";
import { EventLog } from "../src/core/events";

const dbs: ReturnType<typeof openOperationalDb>[] = [];
afterEach(() => {
  for (const db of dbs.splice(0)) db.close();
});

function openDb() {
  const db = openOperationalDb({ dataDir: mkdtempSync(join(tmpdir(), "arco-arco-db-")) });
  dbs.push(db);
  return db;
}

const sample = {
  tool: "memory_propose_update",
  tier: "T2" as const,
  caller: "cli",
  action: { path: "perfil/metas.md", newContent: "x" },
  summary: "update perfil/metas.md",
};

describe("Approvals", () => {
  it("creates a pending approval and lists it", () => {
    const approvals = new Approvals(openDb());
    const created = approvals.create(sample);
    expect(created.status).toBe("pending");
    expect(approvals.list({ status: "pending" }).map((a) => a.id)).toContain(created.id);
  });

  it("applies the stored action through its tool applier on approve", async () => {
    const approvals = new Approvals(openDb());
    const created = approvals.create(sample);

    let seen: unknown;
    const result = await approvals.approve(created.id, {
      memory_propose_update: async (action) => {
        seen = action;
        return { commit: "abc123" };
      },
    });

    expect(seen).toEqual(sample.action);
    expect(result.status).toBe("applied");
    expect(result.result).toEqual({ commit: "abc123" });
  });

  it("does not apply a rejected approval", async () => {
    const approvals = new Approvals(openDb());
    const created = approvals.create(sample);
    expect(approvals.reject(created.id).status).toBe("rejected");
    await expect(approvals.approve(created.id, {})).rejects.toThrow(/is rejected/);
  });

  it("marks failed and rethrows when the applier throws", async () => {
    const approvals = new Approvals(openDb());
    const created = approvals.create(sample);
    await expect(
      approvals.approve(created.id, {
        memory_propose_update: async () => {
          throw new Error("note changed since proposal");
        },
      }),
    ).rejects.toThrow(/note changed/);
    expect(approvals.get(created.id)?.status).toBe("failed");
  });

  it("expires a pending approval after its TTL and refuses to apply it", async () => {
    let now = new Date("2026-01-01T00:00:00Z");
    const approvals = new Approvals(openDb(), { now: () => now });
    const created = approvals.create({ ...sample, ttlMs: 60_000 });

    now = new Date("2026-01-02T00:00:00Z");
    expect(approvals.get(created.id)?.status).toBe("expired");
    await expect(approvals.approve(created.id, {})).rejects.toThrow(/is expired/);
  });

  it("logs an event when approved and when rejected (AGENTS rule 7)", async () => {
    const db = openDb();
    const events = new EventLog(db);
    const approvals = new Approvals(db, { events });

    const approved = approvals.create(sample);
    await approvals.approve(approved.id, { memory_propose_update: async () => ({ commit: "x" }) });
    const rejected = approvals.create(sample);
    approvals.reject(rejected.id);

    const outcomes = events.list().map((event) => event.outcome);
    expect(outcomes).toContain("applied");
    expect(outcomes).toContain("rejected");
  });
});

describe("EventLog", () => {
  it("records and lists events with summarized args", () => {
    const log = new EventLog(openDb());
    log.record({
      caller: "cli",
      tool: "memory_search",
      tier: "T0",
      argsSummary: { q: "x".repeat(500) },
      outcome: "ok",
      durationMs: 3,
    });
    const rows = log.list();
    expect(rows).toHaveLength(1);
    expect(rows[0]?.tool).toBe("memory_search");
    // long strings are truncated, never stored whole
    expect(JSON.stringify(rows[0]?.argsSummary).length).toBeLessThan(300);
  });
});
