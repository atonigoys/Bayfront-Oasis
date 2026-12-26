/**
 * Dates and times, Philippine style.
 *
 * Two kinds of value flow through the app and they are handled differently:
 *   - business dates ("2026-12-21"): a calendar day in Manila. Never shifted by time zone.
 *   - instants (ISO timestamps): shown in Manila time wherever the viewer happens to be.
 */

export const BUSINESS_TIME_ZONE = "Asia/Manila";
const LOCALE = "en-PH";

export type ISODate = string; // YYYY-MM-DD

const pad = (n: number) => String(n).padStart(2, "0");

/** Today's date in Manila. */
export function todayInManila(now: Date = new Date()): ISODate {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: BUSINESS_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

/** The current time in Manila as "HH:MM". */
export function nowTimeInManila(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: BUSINESS_TIME_ZONE,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(now);
}

/** A business date as a Date at noon UTC, which is safe to do calendar arithmetic on. */
export function parseISODate(date: ISODate): Date {
  const [y, m, d] = date.slice(0, 10).split("-").map(Number);
  return new Date(Date.UTC(y, (m || 1) - 1, d || 1, 12));
}

export function toISODate(date: Date): ISODate {
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

export function isISODate(value: unknown): value is ISODate {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  return toISODate(parseISODate(value)) === value;
}

export function addDays(date: ISODate, days: number): ISODate {
  const d = parseISODate(date);
  d.setUTCDate(d.getUTCDate() + days);
  return toISODate(d);
}

/** Adds calendar months, clamping to the last day of a shorter month (31 Mar − 1 month = 28/29 Feb). */
export function addMonths(date: ISODate, months: number): ISODate {
  const d = parseISODate(date);
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + months);
  const lastDay = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0, 12)).getUTCDate();
  d.setUTCDate(Math.min(day, lastDay));
  return toISODate(d);
}

export function diffInDays(from: ISODate, to: ISODate): number {
  return Math.round((parseISODate(to).getTime() - parseISODate(from).getTime()) / 86_400_000);
}

/** Monday of the week containing the date. Weeks run Monday to Sunday, as in the reports. */
export function startOfWeek(date: ISODate): ISODate {
  const d = parseISODate(date);
  const isoDow = d.getUTCDay() === 0 ? 7 : d.getUTCDay();
  return addDays(date, 1 - isoDow);
}

export function startOfMonth(date: ISODate): ISODate {
  return `${date.slice(0, 7)}-01`;
}

export function endOfMonth(date: ISODate): ISODate {
  const d = parseISODate(date);
  return toISODate(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0, 12)));
}

export function startOfYear(date: ISODate): ISODate {
  return `${date.slice(0, 4)}-01-01`;
}

export function endOfYear(date: ISODate): ISODate {
  return `${date.slice(0, 4)}-12-31`;
}

// ---------------------------------------------------------------------------
// Formatting
// ---------------------------------------------------------------------------

type DateStyle = "short" | "medium" | "long" | "full" | "monthYear" | "dayMonth" | "weekday";

const dateFormats: Record<DateStyle, Intl.DateTimeFormatOptions> = {
  short: { month: "numeric", day: "numeric", year: "2-digit" },
  medium: { month: "short", day: "numeric", year: "numeric" },
  long: { month: "long", day: "numeric", year: "numeric" },
  full: { weekday: "long", month: "long", day: "numeric", year: "numeric" },
  monthYear: { month: "long", year: "numeric" },
  dayMonth: { month: "short", day: "numeric" },
  weekday: { weekday: "short", month: "short", day: "numeric" },
};

/** Formats a business date: "Dec 21, 2026" (medium), "Monday, December 21, 2026" (full). */
export function formatDate(date: ISODate | null | undefined, style: DateStyle = "medium"): string {
  if (!date) return "—";
  const d = parseISODate(date);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat(LOCALE, { ...dateFormats[style], timeZone: "UTC" }).format(d);
}

/** Formats an instant in Manila time: "Dec 21, 2026, 5:30 PM". */
export function formatDateTime(instant: string | Date | null | undefined, options: { seconds?: boolean } = {}): string {
  if (!instant) return "—";
  const d = typeof instant === "string" ? new Date(instant) : instant;
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat(LOCALE, {
    timeZone: BUSINESS_TIME_ZONE,
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    second: options.seconds ? "2-digit" : undefined,
    hour12: true,
  }).format(d);
}

/** The Manila calendar date of an instant. */
export function instantToISODate(instant: string | Date): ISODate {
  return todayInManila(typeof instant === "string" ? new Date(instant) : instant);
}

/** Formats a time of day: "17:30:00" becomes "5:30 PM". */
export function formatTime(time: string | null | undefined): string {
  if (!time) return "—";
  const [h, m] = time.split(":").map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return "—";
  const period = h >= 12 ? "PM" : "AM";
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${hour12}:${pad(m)} ${period}`;
}

/** Every half hour of the day as HH:MM, from "00:00" to "23:30". */
export const halfHourTimes: readonly string[] = Array.from({ length: 48 }, (_, i) => `${pad(Math.floor(i / 2))}:${i % 2 ? "30" : "00"}`);

/**
 * The half hours to offer, leaving out those up to `after` and outside `hours`. The current value is
 * always included, so a reservation saved at another minute keeps its time.
 */
export function timeChoices(current: string, after?: string, hours?: { first: string; last: string }): string[] {
  const times = halfHourTimes.filter((t) => (!after || t > after) && (!hours || (t >= hours.first && t <= hours.last)));
  return current && !times.includes(current) ? [...times, current].sort() : times;
}

/** "5:30 PM – 10:00 PM", or just the start when there is no end time. */
export function formatTimeRange(start: string | null | undefined, end: string | null | undefined): string {
  if (!start) return "—";
  return end ? `${formatTime(start)} – ${formatTime(end)}` : formatTime(start);
}

/** "Dec 1 – 21, 2026", "Nov 28 – Dec 4, 2026", "Dec 21, 2026". */
export function formatDateRange(from: ISODate | null | undefined, to: ISODate | null | undefined): string {
  if (!from && !to) return "All time";
  if (!from) return `Up to ${formatDate(to)}`;
  if (!to) return `From ${formatDate(from)}`;
  if (from === to) return formatDate(from);
  const sameYear = from.slice(0, 4) === to.slice(0, 4);
  const sameMonth = sameYear && from.slice(5, 7) === to.slice(5, 7);
  if (sameMonth) {
    return `${formatDate(from, "dayMonth")} – ${parseISODate(to).getUTCDate()}, ${to.slice(0, 4)}`;
  }
  if (sameYear) return `${formatDate(from, "dayMonth")} – ${formatDate(to)}`;
  return `${formatDate(from)} – ${formatDate(to)}`;
}

/** "in 3 days", "yesterday", "today": relative to today in Manila. */
export function relativeDay(date: ISODate, today: ISODate = todayInManila()): string {
  const diff = diffInDays(today, date);
  if (diff === 0) return "today";
  if (diff === 1) return "tomorrow";
  if (diff === -1) return "yesterday";
  if (diff > 1 && diff < 60) return `in ${diff} days`;
  if (diff < -1 && diff > -60) return `${-diff} days ago`;
  return formatDate(date);
}

/** "2 hours ago", "just now": for activity feeds. Falls back to the date after a week. */
export function timeAgo(instant: string | Date | null | undefined, now: Date = new Date()): string {
  if (!instant) return "—";
  const d = typeof instant === "string" ? new Date(instant) : instant;
  const seconds = Math.round((now.getTime() - d.getTime()) / 1000);
  if (!Number.isFinite(seconds)) return "—";
  if (seconds < 45) return "just now";
  if (seconds < 3600) {
    const m = Math.max(1, Math.round(seconds / 60));
    return `${m} ${m === 1 ? "minute" : "minutes"} ago`;
  }
  if (seconds < 86_400) {
    const h = Math.round(seconds / 3600);
    return `${h} ${h === 1 ? "hour" : "hours"} ago`;
  }
  if (seconds < 7 * 86_400) {
    const days = Math.round(seconds / 86_400);
    return `${days} ${days === 1 ? "day" : "days"} ago`;
  }
  return formatDateTime(d);
}

// ---------------------------------------------------------------------------
// Date ranges for filters and reports
// ---------------------------------------------------------------------------

export interface DateRange {
  from: ISODate;
  to: ISODate;
}

export type RangePreset =
  | "today"
  | "yesterday"
  | "last7"
  | "last30"
  | "last90"
  | "thisWeek"
  | "thisMonth"
  | "lastMonth"
  | "thisYear"
  | "lastYear"
  | "custom";

export const rangePresets: { value: Exclude<RangePreset, "custom">; label: string }[] = [
  { value: "today", label: "Today" },
  { value: "yesterday", label: "Yesterday" },
  { value: "last7", label: "Last 7 days" },
  { value: "last30", label: "Last 30 days" },
  { value: "last90", label: "Last 90 days" },
  { value: "thisWeek", label: "This week" },
  { value: "thisMonth", label: "This month" },
  { value: "lastMonth", label: "Last month" },
  { value: "thisYear", label: "This year" },
  { value: "lastYear", label: "Last year" },
];

export function resolvePreset(preset: Exclude<RangePreset, "custom">, today: ISODate = todayInManila()): DateRange {
  switch (preset) {
    case "today":
      return { from: today, to: today };
    case "yesterday":
      return { from: addDays(today, -1), to: addDays(today, -1) };
    case "last7":
      return { from: addDays(today, -6), to: today };
    case "last30":
      return { from: addDays(today, -29), to: today };
    case "last90":
      return { from: addDays(today, -89), to: today };
    case "thisWeek":
      return { from: startOfWeek(today), to: today };
    case "thisMonth":
      return { from: startOfMonth(today), to: today };
    case "lastMonth": {
      const start = addMonths(startOfMonth(today), -1);
      return { from: start, to: endOfMonth(start) };
    }
    case "thisYear":
      return { from: startOfYear(today), to: today };
    case "lastYear": {
      const start = `${Number(today.slice(0, 4)) - 1}-01-01`;
      return { from: start, to: endOfYear(start) };
    }
  }
}

/** The period of equal length immediately before the given one. */
export function previousRange(range: DateRange): DateRange {
  const length = diffInDays(range.from, range.to) + 1;
  return { from: addDays(range.from, -length), to: addDays(range.from, -1) };
}

export type Bucket = "day" | "week" | "month" | "year";

/** A sensible chart grouping for a range: days up to ~2 months, then weeks, then months. */
export function bucketFor(range: DateRange): Bucket {
  const days = diffInDays(range.from, range.to) + 1;
  if (days <= 62) return "day";
  if (days <= 190) return "week";
  if (days <= 1100) return "month";
  return "year";
}

/** Axis and tooltip label for a bucket's starting date. */
export function formatBucket(date: ISODate, bucket: Bucket, style: "axis" | "full" = "axis"): string {
  switch (bucket) {
    case "day":
      return style === "axis" ? formatDate(date, "dayMonth") : formatDate(date, "full");
    case "week":
      return style === "axis"
        ? formatDate(date, "dayMonth")
        : `Week of ${formatDateRange(date, addDays(date, 6))}`;
    case "month":
      return style === "axis"
        ? new Intl.DateTimeFormat(LOCALE, { month: "short", year: "2-digit", timeZone: "UTC" }).format(parseISODate(date))
        : formatDate(date, "monthYear");
    case "year":
      return date.slice(0, 4);
  }
}

/** The 6-week grid (Monday first) that contains the given month, for the reservation calendar. */
export function monthGrid(monthStart: ISODate): ISODate[] {
  const first = startOfWeek(startOfMonth(monthStart));
  return Array.from({ length: 42 }, (_, i) => addDays(first, i));
}
