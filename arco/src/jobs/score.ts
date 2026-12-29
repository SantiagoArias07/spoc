import { fold } from "../core/text";
import type { JobInput } from "./models";
import type { Preferences, Profile, Skill } from "./profile";

export interface JobScore {
  /** 0 to 100, or null when there was nothing to compare. */
  score: number | null;
  skillsScore: number | null;
  preferencesScore: number | null;
  /** Requirements covered at working level or better. */
  matches: { requirement: string; skill: string; level: number | null }[];
  /** The rest, each with why. A requirement is in exactly one of the two lists. */
  gaps: { requirement: string; why: string }[];
  /** The score explained in Spanish, what counts against first. */
  reasons: string[];
}

const SKILLS_WEIGHT = 0.7;
/** How much of a requirement each level covers. Solid (3) is already enough for the job. */
const LEVEL_CREDIT = new Map([
  [1, 0.4],
  [2, 0.7],
  [3, 1],
  [4, 1],
  [5, 1],
]);
const UNRATED_CREDIT = 0.7;
const LEARNING_CREDIT = 0.25;

/** Other common spellings of the same skill, after {@link skillKey} has cleaned them up. */
const ALIASES = new Map([
  ["js", "javascript"],
  ["ecmascript", "javascript"],
  ["es6", "javascript"],
  ["ts", "typescript"],
  ["py", "python"],
  ["python3", "python"],
  ["golang", "go"],
  ["postgres", "postgresql"],
  ["mongo", "mongodb"],
  ["k8s", "kubernetes"],
  ["html5", "html"],
  ["css3", "css"],
  ["tailwindcss", "tailwind"],
  ["csharp", "c#"],
  ["cpp", "c++"],
  ["dotnet", "net"],
  ["amazonwebservices", "aws"],
  ["googlecloud", "gcp"],
  ["googlecloudplatform", "gcp"],
  ["machinelearning", "ml"],
  ["aprendizajeautomatico", "ml"],
  ["english", "ingles"],
]);

/** Identity of a skill name, so "React.js" and "react" match but "Java" and "JavaScript" do not. */
export function skillKey(name: string): string {
  const key = fold(name)
    .replace(/\(.*?\)/g, " ") // "AWS (EC2, S3)"
    .replace(/\s+v?(?:\d{1,2}|(?:19|20)\d\d)(?:\.\d+)*\+?\s*$/, "") // "Python 3.11", "Java 17+"
    .replace(/[^\p{L}\p{N}+#]+/gu, "");
  const bare = key.length > 2 ? key.replace(/js$/, "") : key; // "react.js", but not "js"
  return ALIASES.get(bare) ?? bare;
}

/** Names whose slash is part of the name, not a separator. */
const SLASHED_NAMES = /\b(?:ci\s*\/\s*cd|tcp\s*\/\s*ip|pl\s*\/\s*sql)\b/gi;

/**
 * Keys of every skill named in one entry: "Node + Express", "Go y Rust", "Nube (AWS, Azure)".
 * A plus sign only separates between spaces, so "C++" stays whole.
 */
export function skillKeys(entry: string): string[] {
  const parts = entry
    .replace(SLASHED_NAMES, (name) => name.replace(/[\s/]+/g, ""))
    .split(/[/,()]|\s(?:\+|y|o|and|or)\s/i);
  return [...new Set(parts.map(skillKey).filter((key) => key !== ""))];
}

/**
 * Score a posting against the profile: 70% skills, 30% preferences. Deterministic and with no
 * model involved, so the same posting always gets the same number and every point can be
 * explained; judgement beyond that belongs to the calling model. A part with nothing to
 * compare is left out and said so, never counted as zero.
 */
export function scoreJob(job: JobInput, profile: Profile): JobScore {
  const skills = compareSkills(job.stack, profile);
  const preferences = comparePreferences(job, profile.preferences);

  let total = skills.part ?? preferences.part;
  if (skills.part !== null && preferences.part !== null) {
    total = SKILLS_WEIGHT * skills.part + (1 - SKILLS_WEIGHT) * preferences.part;
  }
  return {
    score: toPercent(total),
    skillsScore: toPercent(skills.part),
    preferencesScore: toPercent(preferences.part),
    matches: skills.matches,
    gaps: skills.gaps,
    reasons: [skills.reason, ...preferences.reasons, ...profile.warnings],
  };
}

const toPercent = (part: number | null): number | null =>
  part === null ? null : Math.round(part * 100);

function compareSkills(
  stack: string[],
  profile: Profile,
): Pick<JobScore, "matches" | "gaps"> & { part: number | null; reason: string } {
  const matches: JobScore["matches"] = [];
  const gaps: JobScore["gaps"] = [];

  // Same skills in any order → one requirement, as first written. Any one of its skills covers it.
  const requirements = new Map<string, { requirement: string; keys: string[] }>();
  for (const requirement of stack) {
    const keys = skillKeys(requirement);
    const id = [...keys].sort().join("/");
    if (id !== "" && !requirements.has(id)) requirements.set(id, { requirement, keys });
  }
  if (requirements.size === 0) {
    const reason = "La vacante no trae requisitos: no comparé tus habilidades.";
    return { part: null, reason, matches, gaps };
  }
  if (profile.skills.length === 0 && profile.learning.length === 0) {
    const reason = "No hay `skills` en perfil/habilidades.md: no comparé tus habilidades.";
    return { part: null, reason, matches, gaps };
  }

  const known = indexSkills(profile.skills);
  const learning = new Set(profile.learning.flatMap(skillKeys));
  let credit = 0;
  for (const { requirement, keys } of requirements.values()) {
    const skill = keys.flatMap((key) => known.get(key) ?? []).reduce(better, undefined);
    if (skill) {
      const { name, level } = skill;
      credit += levelCredit(level);
      if (level === 1) gaps.push({ requirement, why: "lo tienes en nivel básico" });
      else matches.push({ requirement, skill: name, level });
    } else if (keys.some((key) => learning.has(key))) {
      credit += LEARNING_CREDIT;
      gaps.push({ requirement, why: "lo estás aprendiendo" });
    } else {
      gaps.push({ requirement, why: "no está en tu perfil" });
    }
  }
  const part = credit / requirements.size;
  const reason = `Habilidades ${toPercent(part)}/100: cubres ${matches.length} de ${requirements.size} requisitos.`;
  return { part, reason, matches, gaps };
}

const levelCredit = (level: number | null): number =>
  level === null ? UNRATED_CREDIT : (LEVEL_CREDIT.get(level) ?? 0);

/** The skill that covers more; the first one on a tie. */
const better = (best: Skill | undefined, skill: Skill): Skill =>
  best && levelCredit(best.level) >= levelCredit(skill.level) ? best : skill;

/** Skills by key. An entry of its own beats one shared with others, whatever their levels. */
function indexSkills(skills: Skill[]): Map<string, Skill> {
  const own = new Map<string, Skill>();
  const shared = new Map<string, Skill>();
  for (const skill of skills) {
    const keys = skillKeys(skill.name);
    for (const key of keys) {
      if (keys.length === 1) own.set(key, skill);
      else shared.set(key, better(shared.get(key), skill));
    }
  }
  return new Map([...shared, ...own]);
}

function comparePreferences(
  job: JobInput,
  wanted: Preferences | null,
): { part: number | null; reasons: string[] } {
  if (!wanted) {
    const reason = "Sin bloque job_search en perfil/metas.md: no comparé preferencias.";
    return { part: null, reasons: [reason] };
  }
  const pros: string[] = [];
  const cons: string[] = [];
  const missing: string[] = [];

  if (wanted.roles.length > 0) {
    const role = wanted.roles.find((candidate) => mentions(job.title, candidate));
    if (role) pros.push(`el puesto menciona "${role}"`);
    else cons.push(`el puesto no menciona ${anyOf(wanted.roles)}`);
  }
  if (wanted.modalities.length > 0) {
    if (!job.modality) missing.push("modalidad");
    else if (wanted.modalities.includes(job.modality)) pros.push(`es ${job.modality}`);
    else cons.push(`es ${job.modality} y prefieres ${anyOf(wanted.modalities)}`);
  }
  if (wanted.locations.length > 0 && job.modality !== "remoto") {
    const { location } = job;
    // In Santiago's words, not the posting's: the reasons speak for ARCO.
    const place = wanted.locations.find((candidate) => mentions(location ?? "", candidate));
    if (!location) missing.push("ubicación");
    else if (place) pros.push(`está en ${place}`);
    else cons.push(`no está en ${anyOf(wanted.locations)}`);
  }
  if (wanted.seniority.length > 0) {
    if (!job.seniority) missing.push("nivel");
    else if (wanted.seniority.includes(job.seniority)) pros.push(`piden nivel ${job.seniority}`);
    else cons.push(`piden nivel ${job.seniority} y buscas ${anyOf(wanted.seniority)}`);
  }

  const judged = pros.length + cons.length;
  const reasons: string[] = [];
  if (cons.length > 0) reasons.push(`En contra: ${cons.join("; ")}.`);
  if (pros.length > 0) reasons.push(`A favor: ${pros.join("; ")}.`);
  if (missing.length > 0) reasons.push(`La vacante no dice: ${missing.join(", ")}.`);
  return { part: judged === 0 ? null : pros.length / judged, reasons };
}

const anyOf = (options: string[]): string => options.join(" o ");

/** Words of a text, so that different spellings of the same thing compare equal. */
function words(text: string): Set<string> {
  const folded = fold(text)
    .replace(/\b(front|back|full)[\s-]+(end|stack)\b/g, "$1$2")
    .replace(/\b(ciudad de mexico|mexico city)\b/g, "cdmx");
  return new Set(folded.match(/[\p{L}\p{N}+#]+/gu));
}

/** Whether a text has every word of a phrase. Whole words: "IA" is not in "especialista". */
function mentions(text: string, phrase: string): boolean {
  const present = words(text);
  const needed = [...words(phrase)];
  return needed.length > 0 && needed.every((word) => present.has(word));
}
