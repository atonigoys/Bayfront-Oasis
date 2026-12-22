import { addDays, endOfMonth, isISODate, startOfMonth, startOfWeek } from "@/lib/dates";
import { bookingStatuses } from "@/lib/constants";
import type { BookingStatus, ReservationType } from "@/types/domain";

/**
 * The reservations page keeps all of its state in the URL, so any view can be
 * linked to, refreshed and reached with the back button:
 *
 *   ?view=calendar|day|list|requests   which view
 *   &date=YYYY-MM-DD                   the day shown, or any day of the month shown
 *   &type=dining|event                 reservation type (calendar, day and list)
 *   &status=pending|confirmed|…        list only
 *   &q=…                               list search
 *   &when=upcoming|week|month|past|all|custom  (+ from, to)   list dates
 *   &page=2                            list page, one-based
 *   &new=1 (&customer=<id>)            opens the new-reservation form
 */

export type ReservationView = "calendar" | "day" | "list" | "requests";
export const reservationViews: { value: ReservationView; label: string }[] = [
  { value: "calendar", label: "Calendar" },
  { value: "day", label: "Day" },
  { value: "list", label: "List" },
  { value: "requests", label: "Requests" },
];

export type ParamChanges = Record<string, string | null>;
export type UpdateParams = (changes: ParamChanges) => void;

export function parseView(params: URLSearchParams): ReservationView {
  const view = params.get("view");
  if (view === "calendar" || view === "day" || view === "list" || view === "requests") return view;
  // A link that only carries list filters (?status=pending) means the list.
  if (params.has("status") || params.has("q") || params.has("when")) return "list";
  return "calendar";
}

export function parseStatus(value: string | null): BookingStatus | null {
  return bookingStatuses.includes(value as BookingStatus) ? (value as BookingStatus) : null;
}

export function parseType(value: string | null): ReservationType | null {
  return value === "dining" || value === "event" ? value : null;
}

export type WhenFilter = "upcoming" | "week" | "month" | "past" | "all" | "custom";
export const whenOptions: { value: WhenFilter; label: string }[] = [
  { value: "upcoming", label: "Upcoming" },
  { value: "week", label: "This week" },
  { value: "month", label: "This month" },
  { value: "past", label: "Past" },
  { value: "all", label: "All dates" },
  { value: "custom", label: "Custom range" },
];

/**
 * Which dates the list covers. With no choice made it shows upcoming
 * reservations, unless the link asked for a status: then every date counts, so
 * a figure such as "pending reservations" on another page matches the list.
 */
export function parseWhen(params: URLSearchParams): WhenFilter {
  const value = params.get("when");
  if (whenOptions.some((option) => option.value === value)) return value as WhenFilter;
  return params.has("status") ? "all" : "upcoming";
}

export interface ListDates {
  from: string | null;
  to: string | null;
  /** Soonest first for views that look ahead; latest first for history. */
  ascending: boolean;
}

export function resolveWhen(when: WhenFilter, params: URLSearchParams, today: string): ListDates {
  switch (when) {
    case "upcoming":
      return { from: today, to: null, ascending: true };
    case "week": {
      const start = startOfWeek(today);
      return { from: start, to: addDays(start, 6), ascending: true };
    }
    case "month":
      return { from: startOfMonth(today), to: endOfMonth(today), ascending: true };
    case "past":
      return { from: null, to: addDays(today, -1), ascending: false };
    case "all":
      return { from: null, to: null, ascending: false };
    case "custom": {
      const from = params.get("from");
      const to = params.get("to");
      return { from: isISODate(from) ? from : null, to: isISODate(to) ? to : null, ascending: true };
    }
  }
}

export function reservationPath(id: string): string {
  return `/admin/reservations/${id}`;
}

export function dayViewPath(date: string, type: ReservationType | null = null): string {
  return `/admin/reservations?view=day&date=${date}${type ? `&type=${type}` : ""}`;
}

/** "6 PM", "6:30 PM": a time short enough for a calendar cell. */
export function shortTime(time: string | null | undefined): string {
  if (!time) return "";
  const [h, m] = time.split(":").map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return "";
  const hour = h % 12 === 0 ? 12 : h % 12;
  return `${hour}${m === 0 ? "" : `:${String(m).padStart(2, "0")}`} ${h >= 12 ? "PM" : "AM"}`;
}
