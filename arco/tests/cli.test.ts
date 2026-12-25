import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { tempVault } from "./helpers";

const cliPath = fileURLToPath(new URL("../src/cli.ts", import.meta.url));
const loader = fileURLToPath(new URL("../../node_modules/tsx/dist/loader.mjs", import.meta.url));

describe("arco CLI", () => {
  it("does not obey the .env of the folder it happens to start in", () => {
    // An MCP client starts the server in whatever project is open, and that .env is not ours.
    const temp = tempVault();
    const project = join(temp.root, "some-project");
    mkdirSync(project);
    writeFileSync(join(project, ".env"), "ARCO_TIMEZONE=Not/Ours\n");
    const output = execFileSync(process.execPath, ["--import", loader, cliPath, "doctor"], {
      cwd: project,
      encoding: "utf8",
      env: { PATH: process.env.PATH, ARCO_VAULT_PATH: temp.vault, ARCO_DATA_DIR: temp.data },
    });
    expect(output).toContain("config: tz=");
    expect(output).not.toContain("Not/Ours");
  }, 30000);
});
