import { z } from "zod";
import { JobStatus } from "../jobs/models";
import { refreshSummary, SummaryResult } from "../jobs/summary";
import { defineTool } from "./registry";

export const jobUpdateStatus = defineTool(
  {
    name: "job_update_status",
    title: "Move a job in the pipeline",
    description:
      "Record where a saved job stands, when Santiago says it changed. It only updates his " +
      "pipeline: it never applies, writes to anyone or withdraws. rechazo is the company's no; " +
      "descartada is his.",
    tier: "T1",
    input: z.object({ id: z.number().int().positive(), status: JobStatus }),
    output: z.object({
      id: z.number(),
      previous: JobStatus,
      status: JobStatus,
      summary: SummaryResult,
    }),
  },
  async (input, ctx) => {
    const { job, previous } = ctx.jobs.setStatus(input.id, input.status);
    const summary = await refreshSummary(ctx, `jobs: #${job.id} ${previous} -> ${job.status}`);
    return { id: job.id, previous, status: job.status, summary };
  },
);
