import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Safety rail 1: dev/test commands pass ARCO_VAULT_PATH/ARCO_DATA_DIR explicitly to
// avoid the real vault that `.env` points to. That only works because Node lets an
// already-set process.env value win over a `.env` file. This guards that assumption:
// if a future Node reverses the precedence, this test fails and we catch it.
describe("env precedence (safety rail)", () => {
  const KEY = "ARCO_VAULT_PATH";

  it("explicit process.env wins over .env (process.loadEnvFile)", () => {
    const prev = process.env[KEY];
    const dir = mkdtempSync(join(tmpdir(), "arco-env-"));
    const envFile = join(dir, ".env");
    writeFileSync(envFile, `${KEY}=/from-dotenv\n`);
    try {
      process.env[KEY] = "/explicit";
      process.loadEnvFile(envFile);
      expect(process.env[KEY]).toBe("/explicit");
    } finally {
      if (prev === undefined) delete process.env[KEY];
      else process.env[KEY] = prev;
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
