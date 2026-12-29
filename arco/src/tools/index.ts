// Importing a tool module registers it via defineTool. Both the CLI and the MCP
// server import this barrel, so both expose exactly the same set of tools.
import "./memory-search";
import "./memory-read";
import "./inbox-capture";
import "./journal-append";
import "./memory-propose-update";
import "./job-add";
import "./job-score";
import "./job-pipeline";
import "./job-update-status";

export * from "./registry";
