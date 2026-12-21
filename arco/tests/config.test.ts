import { homedir } from "node:os";
import { describe, expect, it } from "vitest";
import { expandPath, loadConfig } from "../src/core/config";

describe("loadConfig", () => {
  it("applies defaults when env is empty", () => {
    const config = loadConfig({ env: {} });
    expect(config.timezone).toBe("America/Mexico_City");
    expect(config.readOnly).toBe(false);
    expect(config.vaultPath).toContain("spoc-vault");
  });

  it("reads ARCO_* overrides and parses readOnly from a string", () => {
    const config = loadConfig({
      env: {
        ARCO_TIMEZONE: "UTC",
        ARCO_READ_ONLY: "true",
        ARCO_VAULT_PATH: "/tmp/v",
        ARCO_DATA_DIR: "/tmp/d",
      },
    });
    expect(config.timezone).toBe("UTC");
    expect(config.readOnly).toBe(true);
    expect(config.vaultPath).toBe("/tmp/v");
    expect(config.dataDir).toBe("/tmp/d");
  });
});

describe("expandPath", () => {
  it("expands a leading ~ to the home directory", () => {
    expect(expandPath("~/spoc-vault")).toBe(`${homedir()}/spoc-vault`);
  });
});
