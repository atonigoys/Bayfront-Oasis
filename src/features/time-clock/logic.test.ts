import { describe, expect, it } from "vitest";
import { cutOffFor, type Shift, shiftInstants, shiftStatus, type StaffMember, summarizeHours, workedMinutes } from "./logic";

const at = (time: string, date = "2027-01-05") => new Date(`${date}T${time}:00+08:00`);
const shift = (part: Partial<Shift>): Shift => ({
  id: "s", staff_member_id: "a", clock_in: at("10:00").toISOString(), clock_out: null, approved_at: null, correction_reason: null, breaks: [], ...part,
});
const member = (id: string, is_active = true): StaffMember => ({ id, name: id, job: "", is_active, has_pin: true, sort_order: 0 });

describe("2-week cut-offs", () => {
  it("count 14 days from the first day, before and after it", () => {
    expect(cutOffFor("2027-01-04", "2027-01-04")).toEqual({ from: "2027-01-04", to: "2027-01-17" });
    expect(cutOffFor("2027-01-17", "2027-01-04").from).toBe("2027-01-04");
    expect(cutOffFor("2027-01-18", "2027-01-04").from).toBe("2027-01-18");
    expect(cutOffFor("2027-01-03", "2027-01-04")).toEqual({ from: "2026-12-21", to: "2027-01-03" });
    expect(cutOffFor("2027-01-18", "2027-01-04", -1).from).toBe("2027-01-04");
  });
});

describe("hours", () => {
  it("leave out breaks, and count nothing for a missed clock-out", () => {
    const s = shift({ clock_out: at("19:00").toISOString(), breaks: [{ started_at: at("14:00").toISOString(), ended_at: at("14:30").toISOString() }] });
    expect(workedMinutes(s, at("20:00"))).toBe(510);
    const open = shift({});
    expect(workedMinutes(open, at("12:00"))).toBe(120);
    expect(shiftStatus(open, at("12:00", "2027-01-06"))).toBe("missed");
    expect(workedMinutes(open, at("12:00", "2027-01-06"))).toBeNull();
  });
  it("add up per person, and keep people who left while they have shifts", () => {
    const done = { clock_out: at("12:00").toISOString() };
    const rows = summarizeHours([member("a"), member("b", false), member("c", false)], [shift(done), shift({ ...done, approved_at: "x" }), shift({ ...done, staff_member_id: "b" })], at("20:00"));
    expect(rows.map((r) => [r.member.id, r.days, r.approved, r.waiting])).toEqual([["a", 1, 120, 120], ["b", 1, 0, 120]]);
  });
  it("read an end before the start as the next morning, in Philippine time", () => {
    expect(shiftInstants("2027-01-05", "17:00", "01:30")).toEqual({ clockIn: "2027-01-05T09:00:00.000Z", clockOut: "2027-01-05T17:30:00.000Z" });
  });
});
