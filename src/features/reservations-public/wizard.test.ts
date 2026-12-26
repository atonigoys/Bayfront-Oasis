import { describe, expect, it } from "vitest";
import { emptyReservation, validateStep } from "./wizard";

const today = "2026-12-26";
const at = (date: string, time: string) =>
  validateStep("when", { ...emptyReservation, type: "dining", date, time, guests: "2" }, today, "18:30").time;

describe("reservation time", () => {
  it("refuses a time that has passed today", () => {
    expect(at(today, "10:00")).toMatch(/already passed/);
    expect(at(today, "18:30")).toMatch(/already passed/);
  });

  it("accepts a later time today and any time on another day", () => {
    expect(at(today, "18:31")).toBeUndefined();
    expect(at("2026-12-27", "10:30")).toBeUndefined();
  });

  it("accepts only 10:00 AM to 9:00 PM", () => {
    expect(at("2026-12-27", "10:00")).toBeUndefined();
    expect(at("2026-12-27", "21:00")).toBeUndefined();
    expect(at("2026-12-27", "09:30")).toBe("Choose a time from 10:00 AM to 9:00 PM.");
    expect(at("2026-12-27", "21:30")).toBe("Choose a time from 10:00 AM to 9:00 PM.");
  });
});
