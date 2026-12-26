import { describe, expect, it } from "vitest";
import { emptyReservation, validateStep } from "./wizard";

const today = "2026-12-26";
const at = (date: string, time: string) =>
  validateStep("when", { ...emptyReservation, type: "dining", date, time, guests: "2" }, today, "18:30").time;

describe("reservation time", () => {
  it("refuses a time that has passed today", () => {
    expect(at(today, "09:00")).toMatch(/already passed/);
    expect(at(today, "18:30")).toMatch(/already passed/);
  });

  it("accepts a later time today and any time on another day", () => {
    expect(at(today, "18:31")).toBeUndefined();
    expect(at("2026-12-27", "09:00")).toBeUndefined();
  });
});
