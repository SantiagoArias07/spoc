// A separate ARCO process for concurrency.test.ts: node --import tsx writer.ts <mode> <vault> <data> <name>

import { createRuntime } from "../../src/context";
import { loadConfig } from "../../src/core/config";
import { getTool } from "../../src/tools/index";

const [mode, vault, data, name] = process.argv.slice(2);
const config = loadConfig({
  env: { ARCO_VAULT_PATH: vault, ARCO_DATA_DIR: data, ARCO_VAULT_PUSH: "false" },
});
const runtime = createRuntime("cli", config);

if (mode === "hold") {
  // Take the lock and never let go: the test kills this process.
  setInterval(() => {}, 1000);
  await runtime.ctx.vault.update(
    "00-inbox/hold.md",
    () => {
      console.log("ready");
      return new Promise<string>(() => {});
    },
    "never",
  );
} else {
  console.log("ready");
  await new Promise((go) => process.stdin.once("data", go));
  for (let n = 1; n <= 5; n++) {
    const text = `${name}-${n}`;
    for (const [tool, input] of [
      ["journal_append", { text }],
      ["inbox_capture", { title: "Misma idea", text }],
    ] as const) {
      const result = await getTool(tool)?.invoke(input, runtime.ctx);
      if (result?.kind !== "ok") throw new Error(`${tool}: ${JSON.stringify(result)}`);
    }
  }
  await runtime.close();
  process.exit(0);
}
