import { describe, expect, it } from "vitest";

/** Every module in the M0 skeleton must at least load without error. */
describe("module graph", () => {
  it("loads all ARCO modules", async () => {
    const modules = await Promise.all([
      import("../src/core/config"),
      import("../src/core/events"),
      import("../src/core/policy"),
      import("../src/core/approvals"),
      import("../src/core/scheduler"),
      import("../src/memory/vault"),
      import("../src/memory/index"),
      import("../src/memory/models"),
      import("../src/tools/registry"),
      import("../src/brain/base"),
      import("../src/brain/router"),
      import("../src/brain/loop"),
      import("../src/brain/costs"),
      import("../src/brain/providers/index"),
      import("../src/routines/loader"),
      import("../src/routines/runner"),
      import("../src/gateway/mcpServer"),
      import("../src/gateway/api"),
      import("../src/doctor"),
      import("../src/version"),
    ]);
    expect(modules).toHaveLength(20);
  });
});
