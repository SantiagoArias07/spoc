import { setTimeout as sleep } from "node:timers/promises";
import Database from "better-sqlite3";

const RETRY_MS = 25;

/**
 * Run `fn` while holding a lock that every ARCO process on this machine respects. The lock is an
 * exclusive SQLite transaction on `lockFile`: the operating system drops it when its process dies,
 * so a crash never leaves it behind. Waiting retries with timers, so the event loop stays free.
 */
export async function withFileLock<T>(
  lockFile: string,
  timeoutMs: number,
  fn: () => Promise<T>,
): Promise<T> {
  const db = new Database(lockFile, { timeout: 0 });
  try {
    const deadline = performance.now() + timeoutMs;
    while (!tryLock(db)) {
      if (performance.now() >= deadline) {
        throw new Error(
          `vault is busy: another ARCO process has been writing for ${timeoutMs / 1000} s. ` +
            "Nothing was saved; try again",
        );
      }
      await sleep(RETRY_MS);
    }
    return await fn();
  } finally {
    db.close(); // ends the transaction too
  }
}

function tryLock(db: Database.Database): boolean {
  try {
    db.exec("BEGIN EXCLUSIVE");
    return true;
  } catch (error) {
    if (error instanceof Database.SqliteError && error.code.startsWith("SQLITE_BUSY")) return false;
    throw error;
  }
}
