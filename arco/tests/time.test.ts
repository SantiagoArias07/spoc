import { describe, expect, it } from "vitest";
import { zonedParts } from "../src/core/time";

describe("zonedParts", () => {
  it("uses the given timezone, not UTC", () => {
    // 05:00Z is still 2025-12-31 23:00 in America/Mexico_City (UTC-6).
    const parts = zonedParts(new Date("2026-01-01T05:00:00Z"), "America/Mexico_City");
    expect(parts.date).toBe("2025-12-31");
    expect(parts.year).toBe("2025");
    expect(parts.hhmm).toBe("2300");
    expect(parts.hm).toBe("23:00");
  });
});
