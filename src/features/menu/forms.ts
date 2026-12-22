import type { z } from "zod";

/** The first validation message for each field of a failed zod parse, keyed by field name. */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.length > 0 ? issue.path.join(".") : "_form";
    if (!(key in out)) out[key] = issue.message;
  }
  return out;
}

/** "" becomes null; "12" becomes 12; anything else is rejected with `undefined`. */
export function parseOptionalCount(text: string): number | null | undefined {
  const trimmed = text.trim();
  if (trimmed === "") return null;
  if (!/^\d{1,5}$/.test(trimmed)) return undefined;
  const n = Number(trimmed);
  return n > 0 ? n : undefined;
}

/** "20 to 150 guests", "from 20 guests", "up to 150 guests", or null when no limit is set. */
export function guestRange(min: number | null, max: number | null): string | null {
  if (min && max) return min === max ? `${min.toLocaleString("en-PH")} guests` : `${min.toLocaleString("en-PH")} to ${max.toLocaleString("en-PH")} guests`;
  if (min) return `From ${min.toLocaleString("en-PH")} guests`;
  if (max) return `Up to ${max.toLocaleString("en-PH")} guests`;
  return null;
}
