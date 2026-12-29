/**
 * Environment for every git command ARCO runs: this process's, without the inherited `GIT_*`.
 * Those can aim git at another repository (hooks and aliases set GIT_DIR) or add settings (say,
 * a different push URL). The vault only obeys its own `.git/config` and Santiago's git config.
 */
export function gitEnv(extra: Record<string, string>): NodeJS.ProcessEnv {
  const inherited = Object.entries(process.env).filter(([name]) => !name.startsWith("GIT_"));
  return { ...Object.fromEntries(inherited), ...extra };
}
