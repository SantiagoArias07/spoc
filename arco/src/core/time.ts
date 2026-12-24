export interface ZonedParts {
  /** e.g. "2026" */
  year: string;
  /** e.g. "2026-01-01" */
  date: string;
  /** e.g. "0830" (for filenames) */
  hhmm: string;
  /** e.g. "08:30" (for display) */
  hm: string;
}

/** The calendar parts of an instant in a given IANA timezone (default `ARCO_TIMEZONE`). */
export function zonedParts(date: Date, timeZone: string): ZonedParts {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(date);

  const get = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((part) => part.type === type)?.value ?? "";

  const year = get("year");
  const month = get("month");
  const day = get("day");
  // Some ICU builds emit "24" for midnight under hour12:false; normalize it.
  const hour = get("hour") === "24" ? "00" : get("hour");
  const minute = get("minute");

  return {
    year,
    date: `${year}-${month}-${day}`,
    hhmm: `${hour}${minute}`,
    hm: `${hour}:${minute}`,
  };
}
