import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const fixtureVault = join(here, "fixtures", "vault");

const SEED_ENV = {
  ...process.env,
  GIT_AUTHOR_NAME: "seed",
  GIT_AUTHOR_EMAIL: "seed@example.com",
  GIT_COMMITTER_NAME: "seed",
  GIT_COMMITTER_EMAIL: "seed@example.com",
};

export const git = (cwd: string, ...args: string[]): string =>
  execFileSync("git", args, { cwd, encoding: "utf8", env: SEED_ENV, stdio: "pipe" }).trim();

export interface TempVault {
  root: string;
  vault: string;
  data: string;
}

/** A temp copy of the fictional vault, as its own git repo with one seed commit on `main`. */
export function tempVault(): TempVault {
  const root = mkdtempSync(join(tmpdir(), "arco-test-"));
  const vault = join(root, "vault");
  cpSync(fixtureVault, vault, { recursive: true });
  git(vault, "init", "-q", "-b", "main");
  git(vault, "add", "-A");
  git(vault, "commit", "-qm", "seed");
  return { root, vault, data: join(root, "data") };
}

/** The same vault, tracking a temporary bare repo that stands in for the private GitHub one. */
export function tempVaultWithRemote(): TempVault & { remote: string } {
  const temp = tempVault();
  const remote = join(temp.root, "remote.git");
  git(temp.root, "init", "-q", "--bare", "-b", "main", remote);
  git(temp.vault, "remote", "add", "origin", remote);
  git(temp.vault, "push", "-q", "-u", "origin", "main");
  return { ...temp, remote };
}
