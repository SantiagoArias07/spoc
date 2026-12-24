import { describe, expect, it } from "vitest";
import { decide } from "../src/core/policy";

describe("policy.decide", () => {
  it("executes T0 and T1 automatically", () => {
    expect(decide({ tier: "T0", toolName: "memory_read", readOnly: false })).toBe("execute");
    expect(decide({ tier: "T1", toolName: "inbox_capture", readOnly: false })).toBe("execute");
  });

  it("requires approval for T2 and T3", () => {
    expect(decide({ tier: "T2", toolName: "memory_propose_update", readOnly: false })).toBe(
      "approve",
    );
    expect(decide({ tier: "T3", toolName: "email_send", readOnly: false })).toBe("approve");
  });

  it("blocks every write under ARCO_READ_ONLY, leaving only T0", () => {
    expect(decide({ tier: "T0", toolName: "memory_read", readOnly: true })).toBe("execute");
    expect(decide({ tier: "T1", toolName: "inbox_capture", readOnly: true })).toBe(
      "read_only_block",
    );
    expect(decide({ tier: "T2", toolName: "memory_propose_update", readOnly: true })).toBe(
      "read_only_block",
    );
    expect(decide({ tier: "T3", toolName: "email_send", readOnly: true })).toBe("read_only_block");
  });

  it("refuses forbidden tools, even T0 and even read-only", () => {
    const forbidden = new Set(["pay_money"]);
    expect(decide({ tier: "T0", toolName: "pay_money", readOnly: false }, forbidden)).toBe(
      "forbidden",
    );
    expect(decide({ tier: "T0", toolName: "pay_money", readOnly: true }, forbidden)).toBe(
      "forbidden",
    );
  });
});
