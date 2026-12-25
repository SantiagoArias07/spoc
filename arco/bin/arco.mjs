// Starts ARCO from any folder: this is what MCP clients run (docs/MCP.md). Plain JavaScript on
// purpose, because `node --import tsx` obeys the tsconfig.json of the folder it starts in, and its
// `paths` could load that project's code in place of ARCO's own. Here tsx only reads ARCO's.
import { fileURLToPath } from "node:url";
import { register } from "tsx/esm/api";

register({ tsconfig: fileURLToPath(new URL("../../tsconfig.json", import.meta.url)) });
await import("../src/cli.ts");
