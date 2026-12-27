import { addDays, type DateRange, diffInDays, instantToISODate, type ISODate } from "@/lib/dates";

export interface StaffMember {
  id: string;
  name: string;
  job: string;
  is_active: boolean;
  has_pin: boolean;
  sort_order: number;
}

export interface ShiftBreak {
  started_at: string;
  ended_at: string | null;
}

export interface Shift {
  id: string;
  staff_member_id: string;
  clock_in: string;
  clock_out: string | null;
  approved_at: string | null;
  correction_reason: string | null;
  breaks: ShiftBreak[];
}

export type ClockStatus = "out" | "working" | "break";
export type ClockAction = "in" | "break_start" | "break_end" | "out";

/** What the tablet offers next. The database enforces the same order. */
export const nextActions: Record<ClockStatus, ClockAction[]> = {
  out: ["in"],
  working: ["break_start", "out"],
  break: ["break_end"],
};

/** An open shift older than this is a missed clock-out. Keep in step with private.longest_shift() in the database. */
export const MISSED_AFTER_HOURS = 16;
const HOUR = 3_600_000;
const ms = (instant: string) => new Date(instant).getTime();

export function missedClockOut(shift: Shift, now: Date): boolean {
  return shift.clock_out === null && now.getTime() - ms(shift.clock_in) > MISSED_AFTER_HOURS * HOUR;
}

export function shiftStatus(shift: Shift, now: Date): ClockStatus | "missed" {
  if (shift.clock_out) return "out";
  if (missedClockOut(shift, now)) return "missed";
  return shift.breaks.some((b) => !b.ended_at) ? "break" : "working";
}

const breakMs = (shift: Shift, now: Date) =>
  shift.breaks.reduce((sum, b) => sum + ((b.ended_at ? ms(b.ended_at) : now.getTime()) - ms(b.started_at)), 0);

export const breakMinutes = (shift: Shift, now: Date): number => Math.floor(breakMs(shift, now) / 60_000);

/** Whole minutes worked, without breaks. Null for a missed clock-out, which must be corrected before it counts. */
export function workedMinutes(shift: Shift, now: Date): number | null {
  if (missedClockOut(shift, now)) return null;
  const end = shift.clock_out ? ms(shift.clock_out) : now.getTime();
  return Math.max(0, Math.floor((end - ms(shift.clock_in) - breakMs(shift, now)) / 60_000));
}

export function formatMinutes(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h ? `${h} h ${m} min` : `${m} min`;
}

export const CUT_OFF_DAYS = 14;

/** The 2-week cut-off containing a date, counted from the first one, or that many cut-offs before or after it. */
export function cutOffFor(date: ISODate, start: ISODate, offset = 0): DateRange {
  const index = Math.floor(diffInDays(start, date) / CUT_OFF_DAYS) + offset;
  const from = addDays(start, index * CUT_OFF_DAYS);
  return { from, to: addDays(from, CUT_OFF_DAYS - 1) };
}

export interface StaffHours {
  member: StaffMember;
  days: number;
  /** Minutes in finished shifts. Open shifts and missed clock-outs are left out. */
  approved: number;
  waiting: number;
  missed: number;
}

/** Totals per person. Someone taken off the time clock still appears when they have shifts in the period. */
export function summarizeHours(members: StaffMember[], shifts: Shift[], now: Date): StaffHours[] {
  return members
    .map((member) => {
      const own = shifts.filter((s) => s.staff_member_id === member.id);
      const minutes = (approved: boolean) =>
        own.filter((s) => s.clock_out && Boolean(s.approved_at) === approved).reduce((sum, s) => sum + (workedMinutes(s, now) ?? 0), 0);
      return {
        member,
        days: new Set(own.map((s) => instantToISODate(s.clock_in))).size,
        approved: minutes(true),
        waiting: minutes(false),
        missed: own.filter((s) => missedClockOut(s, now)).length,
      };
    })
    .filter((row) => row.member.is_active || row.days > 0);
}

/** A shift's start and end from a Philippine date and two clock times. An end before the start is the next morning. */
export function shiftInstants(date: ISODate, inTime: string, outTime: string): { clockIn: string; clockOut: string } {
  const at = (day: ISODate, time: string) => new Date(`${day}T${time.slice(0, 5)}:00+08:00`).toISOString();
  return { clockIn: at(date, inTime), clockOut: at(outTime < inTime ? addDays(date, 1) : date, outTime) };
}
