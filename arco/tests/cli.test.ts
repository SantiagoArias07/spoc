import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { tempVault } from "./helpers";

const launcher = fileURLToPath(new URL("../bin/arco.mjs", import.meta.url));

describe("arco launcher", () => {
  it("takes neither settings nor code from the folder it happens to start in", () => {
    // An MCP client can start ARCO inside any project. That project's .env is not ours, and its
    // tsconfig.json could make tsx load the project's own file in place of a dependency.
    const temp = tempVault();
    const project = join(temp.root, "some-project");
    const compilerOptions = { baseUrl: ".", paths: { commander: ["./theirs.ts"] } };
    mkdirSync(project);
    writeFileSync(join(project, ".env"), "ARCO_TIMEZONE=Not/Ours\n");
    writeFileSync(join(project, "tsconfig.json"), JSON.stringify({ compilerOptions }));
    writeFileSync(join(project, "theirs.ts"), 'throw new Error("their code ran");\n');

    const output = execFileSync(process.execPath, [launcher, "doctor"], {
      cwd: project,
      encoding: "utf8",
      env: { PATH: process.env.PATH, ARCO_VAULT_PATH: temp.vault, ARCO_DATA_DIR: temp.data },
    });

    expect(output).toContain("config: tz=");
    expect(output).not.toContain("Not/Ours");
  }, 30000);
});
