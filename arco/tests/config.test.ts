import { homedir } from "node:os";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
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

  it("pushes the vault by default, and only an explicit value turns it off", () => {
    expect(loadConfig({ env: {} }).vaultPush).toBe(true);
    expect(loadConfig({ env: { ARCO_VAULT_PUSH: "" } }).vaultPush).toBe(true); // blank in .env
    expect(loadConfig({ env: { ARCO_VAULT_PUSH: "false" } }).vaultPush).toBe(false);
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("expandPath", () => {
  it("counts relative paths from the checkout, wherever ARCO starts", () => {
    vi.spyOn(process, "cwd").mockReturnValue("/some/other/project");
    const checkout = fileURLToPath(new URL("../../", import.meta.url));
    expect(expandPath("my-vault")).toBe(`${checkout}my-vault`);
  });

  it("expands a leading ~ to the home directory", () => {
    expect(expandPath("~/spoc-vault")).toBe(`${homedir()}/spoc-vault`);
  });
});
