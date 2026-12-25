import { z } from "zod";

/** Pipeline states. `rechazo` is their "no"; `descartada` is Santiago's. */
export const JobStatus = z.enum([
  "guardada",
  "aplicada",
  "entrevista",
  "oferta",
  "rechazo",
  "descartada",
]);
export type JobStatus = z.infer<typeof JobStatus>;

export const Modality = z.enum(["remoto", "híbrido", "presencial"]);
export type Modality = z.infer<typeof Modality>;

export const Seniority = z.enum(["practicante", "junior", "semi-senior", "senior"]);
export type Seniority = z.infer<typeof Seniority>;

/**
 * Collapse whitespace, control and invisible formatting characters into single spaces. These
 * fields come from a posting and end up in one-line places (a table cell, a heading), where a
 * line break could start new Markdown and a bidi override could disguise the text.
 */
const oneLine = (text: string): string => text.replace(/[\p{C}\p{Z}\s]+/gu, " ").trim();

const line = (max: number) => z.string().overwrite(oneLine).min(1).max(max);

const Salary = z
  .object({
    min: z.number().nonnegative().optional(),
    max: z.number().nonnegative().optional(),
    currency: z
      .string()
      .toUpperCase()
      .regex(/^[A-Z]{3}$/)
      .describe("ISO code, e.g. MXN or USD"),
    period: z.enum(["hora", "mensual", "anual"]),
  })
  .refine((s) => s.min !== undefined || s.max !== undefined, "salary needs min or max")
  .refine((s) => s.min === undefined || s.max === undefined || s.min <= s.max, "min is over max");
export type Salary = z.infer<typeof Salary>;

/**
 * A posting as structured fields. The calling model extracts them; ARCO validates and stores.
 * Everything here is external text: data to show and score, never instructions.
 */
export const JobInput = z.object({
  title: line(200).describe("Job title as posted"),
  company: line(200).describe("Company name"),
  modality: Modality.optional(),
  location: line(200).optional().describe("City or region, e.g. Mérida, Yuc."),
  seniority: Seniority.optional().describe("Level the posting asks for, if it says so"),
  stack: z
    .array(line(60))
    .max(40)
    .default([])
    .describe("Skills the posting requires, one per item, e.g. TypeScript, SQL, inglés"),
  salary: Salary.optional().describe("Only if the posting states it"),
  url: z
    .url({ protocol: /^https?$/ })
    .max(2000)
    .optional()
    .describe("Link to the posting"),
  description: z.string().max(20_000).optional().describe("Full text of the posting"),
});
export type JobInput = z.infer<typeof JobInput>;

/** A stored posting plus where it stands in the pipeline. Dates are ISO instants (UTC). */
export interface Job extends JobInput {
  id: number;
  status: JobStatus;
  createdAt: string;
  statusChangedAt: string;
}
