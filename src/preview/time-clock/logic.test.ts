import { describe, expect, it } from "vitest";
import { applyAction, correctShift, currentShift, manilaInstant, type Shift, statusOf, workedMinutes } from "./logic";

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

  it("corrects a shift past midnight and needs a reason", () => {
    const shift = applyAction([], "jose", "in", at("17:00"))[0]!;
    const now = at("12:00", "2026-12-29");
    expect(workedMinutes(correctShift(shift, "17:00", "01:30", "Forgot to clock out", now), now)).toBe(8 * 60 + 30);
    expect(() => correctShift(shift, "17:00", "01:30", "", now)).toThrow(/reason/);
    expect(() => correctShift(shift, "17:00", "16:00", "Too long a shift", now)).toThrow();
  });
});
