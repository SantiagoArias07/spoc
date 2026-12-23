import { homedir } from "node:os";
import { resolve } from "node:path";
import { z } from "zod";

/** Expand a leading `~` to the home directory and return an absolute path. */
export function expandPath(input: string): string {
  const expanded = input.startsWith("~") ? input.replace(/^~/, homedir()) : input;
  return resolve(expanded);
}

/** Parse a boolean from an env string ("1", "true", "yes" → true). */
const envBoolean = z
  .union([z.boolean(), z.string()])
  .transform((value) =>
    typeof value === "boolean" ? value : /^(1|true|yes)$/i.test(value.trim()),
  );

const ConfigSchema = z.object({
  vaultPath: z.string().min(1).transform(expandPath),
  dataDir: z.string().min(1).transform(expandPath),
  timezone: z.string().min(1),
  readOnly: envBoolean,
});

export type Config = z.infer<typeof ConfigSchema>;

export interface LoadConfigOptions {
  env?: NodeJS.ProcessEnv;
}

/** Build ARCO's config from `ARCO_*` environment variables, applying defaults. */
export function loadConfig(options: LoadConfigOptions = {}): Config {
  const env = options.env ?? process.env;
  return ConfigSchema.parse({
    vaultPath: env.ARCO_VAULT_PATH ?? "~/spoc-vault",
    dataDir: env.ARCO_DATA_DIR ?? "~/.arco",
    timezone: env.ARCO_TIMEZONE ?? "America/Mexico_City",
    readOnly: env.ARCO_READ_ONLY ?? false,
  });
}
