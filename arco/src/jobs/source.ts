import type { JobInput } from "./models";

/**
 * A place postings could come from on their own: an official API or an RSS feed. Nothing that
 * scrapes against a site's terms of service (AGENTS.md). No source exists yet; today Claude and
 * Duet search with their own connectors and save what is worth keeping through `job_add`.
 */
export interface JobSource {
  /** Short id for the log, e.g. "rss:empresa". */
  readonly name: string;
  /** Current postings mapped to ARCO's fields. Must validate them: they are external data. */
  fetch(): Promise<JobInput[]>;
}
