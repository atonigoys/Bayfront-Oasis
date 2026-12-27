import { describe, expect, it } from "vitest";
import { applyAction, correctShift, currentShift, cutOffFor, manilaInstant, SAMPLE_EMPLOYEES, sampleShifts, type Shift, shiftsIn, statusOf, summarize, validateEmployees, workedMinutes } from "./logic";

const at = (time: string, date = "2026-12-28") => new Date(manilaInstant(date, time));

describe("time clock preview", () => {
  it("counts a shift without its break", () => {
    let shifts: Shift[] = applyAction([], "maria", "in", at("10:00"));
    shifts = applyAction(shifts, "maria", "break-start", at("14:00"));
    expect(statusOf(currentShift(shifts, "maria", at("14:10")))).toBe("break");
    shifts = applyAction(shifts, "maria", "break-end", at("14:30"));
    shifts = applyAction(shifts, "maria", "out", at("19:00"));
    expect(workedMinutes(shifts[0]!, at("20:00"))).toBe(8 * 60 + 30);
    expect(currentShift(shifts, "maria", at("20:00"))).toBeNull();
  });

  it("refuses steps out of order", () => {
    expect(() => applyAction([], "maria", "out", at("10:00"))).toThrow();
    const shifts = applyAction([], "maria", "in", at("10:00"));
    expect(() => applyAction(shifts, "maria", "in", at("10:01"))).toThrow();
  });

  it("counts nothing for a missed clock-out, and lets the person clock in the next day", () => {
    const shifts = applyAction([], "ana", "in", at("10:00"));
    const nextDay = at("10:00", "2026-12-29");
    expect(workedMinutes(shifts[0]!, nextDay)).toBeNull();
    expect(applyAction(shifts, "ana", "in", nextDay)).toHaveLength(2);
  });

  it("counts cut-offs of 14 days, across the new year and backwards", () => {
    expect(cutOffFor("2026-12-21")).toEqual({ from: "2026-12-21", to: "2027-01-03" });
    expect(cutOffFor("2027-01-03")).toEqual({ from: "2026-12-21", to: "2027-01-03" });
    expect(cutOffFor("2027-01-04")).toEqual({ from: "2027-01-04", to: "2027-01-17" });
    expect(cutOffFor("2026-12-20")).toEqual({ from: "2026-12-07", to: "2026-12-20" });
    expect(cutOffFor("2027-01-04", -1).from).toBe("2026-12-21");
  });

  it("keeps a shift that crosses the cut-off in the period it started", () => {
    const shift: Shift = { id: "x", employeeId: "jose", in: manilaInstant("2027-01-03", "18:00"), out: manilaInstant("2027-01-04", "01:00"), breaks: [], approved: true, correction: null };
    expect(shiftsIn([shift], cutOffFor("2027-01-03"))).toHaveLength(1);
    expect(shiftsIn([shift], cutOffFor("2027-01-04"))).toHaveLength(0);
    expect(summarize(SAMPLE_EMPLOYEES, [shift], at("12:00", "2027-01-05"))[1]).toMatchObject({ days: 1, approved: 420, waiting: 0 });
  });

  it("has one missed clock-out and never overlapping samples, at any hour", () => {
    for (let hour = 0; hour < 24; hour++) {
      const now = at(`${String(hour).padStart(2, "0")}:01`);
      const shifts = sampleShifts(now);
      expect(summarize(SAMPLE_EMPLOYEES, shifts, now).reduce((n, s) => n + s.missed, 0)).toBe(1);
      for (const e of SAMPLE_EMPLOYEES) {
        const own = shifts.filter((s) => s.employeeId === e.id && s.id !== "missed").sort((a, b) => a.in.localeCompare(b.in));
        own.forEach((s, i) => i > 0 && expect(own[i - 1]!.out! < s.in).toBe(true));
      }
    }
  });

  it("refuses an empty or repeated staff name", () => {
    const rename = (name: string) => validateEmployees(SAMPLE_EMPLOYEES.map((e, i) => (i === 1 ? { ...e, name } : e)));
    expect(rename("  Juan   Dela Cruz ")[1]!.name).toBe("Juan Dela Cruz");
    expect(() => rename(" ")).toThrow(/staff 2/);
    expect(() => rename("maria santos")).toThrow(/twice/);
  });

  it("corrects a shift past midnight and needs a reason", () => {
    const shift = applyAction([], "jose", "in", at("17:00"))[0]!;
    const now = at("12:00", "2026-12-29");
    expect(workedMinutes(correctShift(shift, "17:00", "01:30", "Forgot to clock out", now), now)).toBe(8 * 60 + 30);
    expect(() => correctShift(shift, "17:00", "01:30", "", now)).toThrow(/reason/);
    expect(() => correctShift(shift, "17:00", "16:00", "Too long a shift", now)).toThrow();
  });
});
