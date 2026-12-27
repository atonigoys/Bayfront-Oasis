import { addDays, type DateRange, diffInDays, instantToISODate, type ISODate } from "@/lib/dates";

// PREVIEW ONLY. Made-up staff, kept in this browser. Nothing here reads or writes the real database.

export interface Employee {
  id: string;
  name: string;
  job: string;
}

export interface Break {
  start: string;
  end: string | null;
}

export interface Shift {
  id: string;
  employeeId: string;
  /** Instants, as ISO strings. */
  in: string;
  out: string | null;
  breaks: Break[];
  approved: boolean;
  /** Why an administrator changed the times, if they did. */
  correction: string | null;
}

export type Status = "out" | "working" | "break";
export type Action = "in" | "break-start" | "break-end" | "out";

export const PREVIEW_PIN = "1234";
export const PIN_LENGTH = 4;
export const MAX_ATTEMPTS = 5;
export const LOCK_SECONDS = 30;
/** An open shift older than this is a missed clock-out, not someone still at work. */
export const MISSED_AFTER_HOURS = 16;

/** Mock names; an administrator can change them. */
export const SAMPLE_EMPLOYEES: Employee[] = [
  { id: "maria", name: "Maria Santos", job: "Server" },
  { id: "jose", name: "Jose Reyes", job: "Cook" },
  { id: "ana", name: "Ana Cruz", job: "Cashier" },
  { id: "paolo", name: "Paolo Garcia", job: "Bartender" },
  { id: "liza", name: "Liza Mendoza", job: "Server" },
  { id: "ramon", name: "Ramon Flores", job: "Kitchen helper" },
];

const HOUR = 3_600_000;
const ms = (instant: string) => new Date(instant).getTime();

/** A Philippine date and clock time as an instant. */
export function manilaInstant(date: ISODate, time: string): string {
  return new Date(`${date}T${time}:00+08:00`).toISOString();
}

export function missedClockOut(shift: Shift, now: Date): boolean {
  return shift.out === null && now.getTime() - ms(shift.in) > MISSED_AFTER_HOURS * HOUR;
}

export function currentShift(shifts: Shift[], employeeId: string, now: Date): Shift | null {
  return shifts.find((s) => s.employeeId === employeeId && s.out === null && !missedClockOut(s, now)) ?? null;
}

export function statusOf(shift: Shift | null): Status {
  if (!shift || shift.out) return "out";
  return shift.breaks.some((b) => b.end === null) ? "break" : "working";
}

export const ACTIONS: Record<Status, Action[]> = {
  out: ["in"],
  working: ["break-start", "out"],
  break: ["break-end"],
};

/** Applies a clock action. Throws if it does not follow from the person's current status. */
export function applyAction(shifts: Shift[], employeeId: string, action: Action, now: Date): Shift[] {
  const current = currentShift(shifts, employeeId, now);
  if (!ACTIONS[statusOf(current)].includes(action)) throw new Error("That does not match your current status. Please start again.");
  const at = now.toISOString();
  if (action === "in" || !current) {
    return [...shifts, { id: `${employeeId}-${now.getTime()}`, employeeId, in: at, out: null, breaks: [], approved: false, correction: null }];
  }
  const next: Shift = { ...current };
  if (action === "out") next.out = at;
  if (action === "break-start") next.breaks = [...current.breaks, { start: at, end: null }];
  if (action === "break-end") next.breaks = current.breaks.map((b) => (b.end ? b : { ...b, end: at }));
  return shifts.map((s) => (s.id === current.id ? next : s));
}

export function breakMinutes(shift: Shift, now: Date): number {
  const total = shift.breaks.reduce((sum, b) => sum + ((b.end ? ms(b.end) : now.getTime()) - ms(b.start)), 0);
  return Math.floor(total / 60_000);
}

/** Minutes worked, without breaks. Null for a missed clock-out, which must be corrected before it can count. */
export function workedMinutes(shift: Shift, now: Date): number | null {
  if (missedClockOut(shift, now)) return null;
  const end = shift.out ? ms(shift.out) : now.getTime();
  return Math.max(0, Math.floor((end - ms(shift.in)) / 60_000) - breakMinutes(shift, now));
}

export function formatMinutes(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h ? `${h} h ${m} min` : `${m} min`;
}

/** An administrator's change to a shift. A clock-out earlier than the clock-in means the next morning. */
export function correctShift(shift: Shift, inTime: string, outTime: string, reason: string, now: Date): Shift {
  if (!inTime || !outTime) throw new Error("Enter both a clock-in and a clock-out time.");
  if (inTime === outTime) throw new Error("Clock-in and clock-out cannot be the same time.");
  if (reason.trim().length < 3) throw new Error("Write a short reason, so there is a record of the change.");
  const date = instantToISODate(shift.in);
  const start = manilaInstant(date, inTime);
  const end = manilaInstant(outTime < inTime ? addDays(date, 1) : date, outTime);
  if (ms(end) > now.getTime()) throw new Error("The clock-out time has not happened yet.");
  if (ms(end) - ms(start) > MISSED_AFTER_HOURS * HOUR) throw new Error(`A shift cannot be longer than ${MISSED_AFTER_HOURS} hours.`);
  const breaks = shift.breaks.map((b) => ({ start: b.start, end: b.end ?? end }));
  if (breaks.some((b) => ms(b.start) < ms(start) || ms(b.end) > ms(end))) {
    throw new Error("These times would leave a recorded break outside the shift.");
  }
  return { ...shift, in: start, out: end, breaks, correction: reason.trim(), approved: false };
}

/** The first day of one cut-off, a Monday. Every other cut-off is counted from it. */
const CUT_OFF_ANCHOR: ISODate = "2026-12-21";
export const CUT_OFF_DAYS = 14;

/** The 2-week cut-off containing a date, or one that many cut-offs before or after it. */
export function cutOffFor(date: ISODate, offset = 0): DateRange {
  const index = Math.floor(diffInDays(CUT_OFF_ANCHOR, date) / CUT_OFF_DAYS) + offset;
  const from = addDays(CUT_OFF_ANCHOR, index * CUT_OFF_DAYS);
  return { from, to: addDays(from, CUT_OFF_DAYS - 1) };
}

/** A shift belongs to the cut-off of the day it started, even when it ends after midnight. */
export const shiftCutOff = (shift: Shift): DateRange => cutOffFor(instantToISODate(shift.in));

export function shiftsIn(shifts: Shift[], period: DateRange): Shift[] {
  return shifts.filter((s) => shiftCutOff(s).from === period.from);
}

export interface StaffSummary {
  employee: Employee;
  days: number;
  /** Minutes in finished shifts. Open shifts and missed clock-outs are left out. */
  approved: number;
  waiting: number;
  missed: number;
}

export function summarize(employees: Employee[], shifts: Shift[], now: Date): StaffSummary[] {
  return employees.map((employee) => {
    const own = shifts.filter((s) => s.employeeId === employee.id);
    const minutes = (approved: boolean) => own.filter((s) => s.out && s.approved === approved).reduce((sum, s) => sum + (workedMinutes(s, now) ?? 0), 0);
    return {
      employee,
      days: new Set(own.map((s) => instantToISODate(s.in))).size,
      approved: minutes(true),
      waiting: minutes(false),
      missed: own.filter((s) => missedClockOut(s, now)).length,
    };
  });
}

/** Tidied names, or an error when one is missing or used twice: the tablet must show who is who. */
export function validateEmployees(employees: Employee[]): Employee[] {
  const tidy = employees.map((e) => ({ ...e, name: e.name.trim().replace(/\s+/g, " "), job: e.job.trim() }));
  tidy.forEach((e, i) => {
    if (e.name.length < 2) throw new Error(`Enter a name for staff ${i + 1}.`);
    if (tidy.some((other, j) => j < i && other.name.toLowerCase() === e.name.toLowerCase())) {
      throw new Error(`"${e.name}" is used twice. Add a last name or initial.`);
    }
  });
  return tidy;
}

/** About three weeks of made-up shifts, so the current and earlier cut-offs both have something to show. */
export function sampleShifts(now: Date): Shift[] {
  const today = instantToISODate(now);
  const current = cutOffFor(today);
  const ago = (minutes: number) => new Date(now.getTime() - minutes * 60_000).toISOString();
  const base = { approved: false, correction: null };
  const shifts: Shift[] = [];
  for (let back = 21; back >= 1; back--) {
    const date = addDays(today, -back);
    SAMPLE_EMPLOYEES.forEach((employee, i) => {
      // One day off a week each; Ana's shift yesterday is the missed clock-out below.
      if ((back + i) % 7 === 0 || (back === 1 && employee.id === "ana")) return;
      const at = (hour: number, minute: number) => manilaInstant(date, `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`);
      const vary = (back * 7 + i * 5) % 20;
      shifts.push({
        ...base,
        id: `${employee.id}-${date}`,
        employeeId: employee.id,
        in: at(10, vary),
        out: at(19, (vary * 3) % 30),
        breaks: [{ start: at(14, vary), end: at(14, vary + 30) }],
        approved: date < current.from || back > 3,
      });
    });
  }
  const missedIn = Math.min(ms(manilaInstant(addDays(today, -1), "10:01")), now.getTime() - 17 * HOUR);
  return [
    ...shifts,
    { ...base, id: "missed", employeeId: "ana", in: new Date(missedIn).toISOString(), out: null, breaks: [] },
    { ...base, id: "open-1", employeeId: "paolo", in: ago(135), out: null, breaks: [] },
    { ...base, id: "open-2", employeeId: "liza", in: ago(200), out: null, breaks: [{ start: ago(12), end: null }] },
  ];
}
