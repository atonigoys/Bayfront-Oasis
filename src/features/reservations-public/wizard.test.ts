import { describe, expect, it } from "vitest";
import { emailPattern } from "./api";
import { emptyReservation, isStep, parseGuests, reachableStep, type ReservationValues, validateStep } from "./wizard";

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

const guestsError = (guests: string) =>
  validateStep("when", { ...emptyReservation, type: "dining", date: "2026-12-27", time: "18:00", guests }, today, "18:30").guests;

describe("number of guests", () => {
  it("accepts a whole number from 1 to 2,000", () => {
    for (const typed of ["1", "2", "25", "2000", " 12 "]) expect(guestsError(typed)).toBeUndefined();
  });

  it("points out anything that is not a whole number, and never reads it as a different one", () => {
    for (const typed of ["2.5", "-5", "2,5", "1,000", "1e3", "ten", "5 guests", "+5", "٥"]) {
      expect(guestsError(typed)).toBe("Enter a whole number of guests.");
      expect(parseGuests(typed)).toBeNull();
    }
  });

  it("keeps the existing messages for nothing entered, 0, and more than 2,000", () => {
    expect(guestsError("")).toBe("Enter the number of guests.");
    expect(guestsError("   ")).toBe("Enter the number of guests.");
    expect(guestsError("0")).toBe("Enter the number of guests.");
    expect(guestsError("2001")).toBe("For more than 2,000 guests, please contact us directly.");
    expect(guestsError("99999")).toBe("For more than 2,000 guests, please contact us directly.");
  });
});

const emailError = (email: string) =>
  validateStep("details", { ...emptyReservation, fullName: "Ana Cruz", phone: "0917 555 0101", email }, today).email;

describe("email address", () => {
  it("refuses a malformed domain", () => {
    for (const typed of ["x@y..com", "x@.com", "x@y.com.", "x@y", "x@-y.com", "x@y-.com", "x@y.c", "x@y_z.com", "x@y.1com", "x y@z.com", "x@@y.com", "x@y,com"]) {
      expect(emailError(typed), typed).toBe("Enter a valid email address.");
    }
  });

  it("accepts ordinary addresses, plus signs and subdomains", () => {
    for (const typed of ["ana@example.com", "ana+bayfront@example.com", "ana.cruz@mail.example.com.ph", "ANA@Example.COM", "a@b-c.io", " ana@example.com ", "ana@xn--bcher-kva.example"]) {
      expect(emailError(typed), typed).toBeUndefined();
    }
  });

  it("still asks for an address when none is given, and keeps the length limit", () => {
    expect(emailError("")).toBe("Enter your email address.");
    expect(emailError(`${"a".repeat(250)}@example.com`)).toBe("Enter a valid email address.");
    expect(emailPattern.test("x@y..com")).toBe(false);
  });
});

describe("the step shown for an address", () => {
  const filled: ReservationValues = {
    ...emptyReservation,
    type: "event",
    date: "2026-12-27",
    time: "18:00",
    guests: "40",
    eventChoice: "weddings",
    fullName: "Ana Cruz",
    phone: "0917 555 0101",
    email: "ana@example.com",
  };

  it("shows the step asked for when everything before it is complete", () => {
    for (const step of ["type", "when", "event", "details", "review"] as const) {
      expect(reachableStep(step, filled, today, "09:00")).toBe(step);
    }
  });

  it("goes no further than the first unfinished step", () => {
    expect(reachableStep("review", emptyReservation, today)).toBe("type");
    expect(reachableStep("details", { ...emptyReservation, type: "dining" }, today)).toBe("when");
    expect(reachableStep("review", { ...filled, eventChoice: "" }, today, "09:00")).toBe("event");
    // After a refresh the contact details are gone (they are kept in memory only): review falls back to them.
    expect(reachableStep("review", { ...filled, fullName: "", phone: "", email: "" }, today, "09:00")).toBe("details");
  });

  it("knows which steps exist for each kind of reservation", () => {
    expect(isStep("event", "event")).toBe(true);
    expect(isStep("event", "dining")).toBe(false);
    expect(isStep("sent", "dining")).toBe(false);
    expect(isStep(null, "dining")).toBe(false);
    expect(reachableStep("event", { ...filled, type: "dining" }, today, "09:00")).toBe("type");
  });
});
