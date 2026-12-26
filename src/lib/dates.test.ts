import { describe, expect, it } from "vitest";
import {
  addDays,
  addMonths,
  bucketFor,
  diffInDays,
  endOfMonth,
  formatDate,
  formatDateRange,
  formatDateTime,
  formatTime,
  isISODate,
  monthGrid,
  previousRange,
  resolvePreset,
  startOfWeek,
  timeChoices,
  todayInManila,
} from "./dates";

describe("business dates", () => {
  it("uses the Manila calendar day, not the viewer's", () => {
    // 21 Dec 2026, 17:30 UTC is already 22 Dec, 01:30 in Manila.
    expect(todayInManila(new Date("2026-12-21T17:30:00Z"))).toBe("2026-12-22");
    expect(todayInManila(new Date("2026-12-21T15:59:59Z"))).toBe("2026-12-21");
  });

  it("does calendar arithmetic without time zone drift", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2028-03-01", -1)).toBe("2028-02-29");
    expect(diffInDays("2026-12-01", "2026-12-21")).toBe(20);
  });

  it("clamps month arithmetic to the end of shorter months", () => {
    expect(addMonths("2026-03-31", -1)).toBe("2026-02-28");
    expect(addMonths("2028-03-31", -1)).toBe("2028-02-29");
    expect(addMonths("2026-01-31", 1)).toBe("2026-02-28");
    expect(endOfMonth("2026-02-10")).toBe("2026-02-28");
  });

  it("starts weeks on Monday", () => {
    expect(startOfWeek("2026-12-21")).toBe("2026-12-21"); // a Monday
    expect(startOfWeek("2026-12-27")).toBe("2026-12-21"); // Sunday belongs to the same week
  });

  it("validates date strings", () => {
    expect(isISODate("2026-02-28")).toBe(true);
    expect(isISODate("2026-02-30")).toBe(false);
    expect(isISODate("21/12/2026")).toBe(false);
  });
});

describe("formatting", () => {
  it("formats business dates", () => {
    expect(formatDate("2026-12-21")).toBe("Dec 21, 2026");
    expect(formatDate("2026-12-21", "full")).toBe("Monday, December 21, 2026");
    expect(formatDate(null)).toBe("—");
  });

  it("formats instants in Manila time", () => {
    expect(formatDateTime("2026-12-21T09:30:00Z")).toMatch(/Dec 21, 2026.*5:30\sPM/);
  });

  it("formats times of day", () => {
    expect(formatTime("17:30:00")).toBe("5:30 PM");
    expect(formatTime("00:05")).toBe("12:05 AM");
    expect(formatTime("12:00:00")).toBe("12:00 PM");
  });

  it("formats ranges compactly", () => {
    expect(formatDateRange("2026-12-01", "2026-12-21")).toBe("Dec 1 – 21, 2026");
    expect(formatDateRange("2026-11-28", "2026-12-04")).toBe("Nov 28 – Dec 4, 2026");
    expect(formatDateRange("2026-12-21", "2026-12-21")).toBe("Dec 21, 2026");
    expect(formatDateRange(null, null)).toBe("All time");
  });
});

describe("report ranges", () => {
  const today = "2026-12-21";

  it("resolves presets", () => {
    expect(resolvePreset("last7", today)).toEqual({ from: "2026-12-15", to: "2026-12-21" });
    expect(resolvePreset("thisMonth", today)).toEqual({ from: "2026-12-01", to: "2026-12-21" });
    expect(resolvePreset("lastMonth", today)).toEqual({ from: "2026-11-01", to: "2026-11-30" });
    expect(resolvePreset("lastYear", today)).toEqual({ from: "2025-01-01", to: "2025-12-31" });
  });

  it("compares with the period of equal length just before", () => {
    expect(previousRange({ from: "2026-12-15", to: "2026-12-21" })).toEqual({ from: "2026-12-08", to: "2026-12-14" });
    expect(previousRange({ from: today, to: today })).toEqual({ from: "2026-12-20", to: "2026-12-20" });
  });

  it("chooses a chart grouping that suits the range", () => {
    expect(bucketFor({ from: "2026-12-01", to: "2026-12-21" })).toBe("day");
    expect(bucketFor({ from: "2026-08-01", to: "2026-12-21" })).toBe("week");
    expect(bucketFor({ from: "2026-01-01", to: "2026-12-21" })).toBe("month");
  });

  it("builds a six-week calendar grid starting on Monday", () => {
    const grid = monthGrid("2026-12-01");
    expect(grid).toHaveLength(42);
    expect(grid[0]).toBe("2026-11-30");
    expect(grid[41]).toBe("2027-01-10");
  });
});

describe("time choices", () => {
  it("offers every half hour of the day", () => {
    const times = timeChoices("");
    expect(times).toHaveLength(48);
    expect(times.every((t) => /^\d{2}:(00|30)$/.test(t))).toBe(true);
    expect([times[0], times[21], times[47]]).toEqual(["00:00", "10:30", "23:30"]);
  });
  it("leaves out times that have passed", () => {
    expect(timeChoices("", "22:33")).toEqual(["23:00", "23:30"]);
    expect(timeChoices("", "22:30")[0]).toBe("23:00");
  });
  it("keeps to the given hours", () => {
    const hours = { first: "10:00", last: "21:00" };
    const times = timeChoices("", undefined, hours);
    expect([times.length, times[0], times.at(-1)]).toEqual([23, "10:00", "21:00"]);
    expect(timeChoices("", "20:10", hours)).toEqual(["20:30", "21:00"]);
    expect(timeChoices("", "21:00", hours)).toEqual([]);
  });
  it("keeps a time saved at another minute", () => {
    expect(timeChoices("18:35")).toContain("18:35");
    expect(timeChoices("18:35")).toHaveLength(49);
  });
});
