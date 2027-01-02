import { RESERVATION_HOURS } from "@/lib/constants";
import { addDays, formatTime, isISODate, nowTimeInManila } from "@/lib/dates";
import type { ReservationType } from "@/types/domain";
import { emailPattern, isValidPhone, MAX_DAYS_AHEAD, MAX_GUESTS, MAX_REQUEST_LENGTH } from "./api";

export type StepId = "type" | "when" | "event" | "details" | "review";

export const stepLabels: Record<StepId, string> = {
  type: "Reservation type",
  when: "Date and guests",
  event: "Your event",
  details: "Your details",
  review: "Review",
};

/** Chosen when a guest is planning an event but has not settled on the kind. */
export const UNSURE_EVENT = "not-sure";

export interface ReservationValues {
  type: ReservationType | "";
  /** YYYY-MM-DD */
  date: string;
  /** HH:MM */
  time: string;
  guests: string;
  /** An event type's slug, UNSURE_EVENT, or "" before a choice is made. */
  eventChoice: string;
  /** An event package id, or "" for none. */
  packageId: string;
  fullName: string;
  phone: string;
  email: string;
  requests: string;
}

export const emptyReservation: ReservationValues = {
  type: "",
  date: "",
  time: "",
  guests: "",
  eventChoice: "",
  packageId: "",
  fullName: "",
  phone: "",
  email: "",
  requests: "",
};

export type ReservationErrors = Partial<Record<keyof ReservationValues, string>>;

/** The steps a guest goes through. Event requests have one more than table requests. */
export function stepsFor(type: ReservationValues["type"]): StepId[] {
  return type === "event" ? ["type", "when", "event", "details", "review"] : ["type", "when", "details", "review"];
}

/** The number of guests as typed, when it is a whole number written in digits; otherwise null. */
export function parseGuests(value: string): number | null {
  const trimmed = value.trim();
  if (!/^\d{1,7}$/.test(trimmed)) return null;
  return Number(trimmed);
}

/**
 * Checks one step. The rules match the checks in the database function
 * `create_booking_request`, so a request that passes here is accepted there.
 */
export function validateStep(
  step: StepId,
  values: ReservationValues,
  today: string,
  now: string = nowTimeInManila(),
): ReservationErrors {
  const errors: ReservationErrors = {};

  if (step === "type" || step === "review") {
    if (values.type !== "dining" && values.type !== "event") {
      errors.type = "Choose what you would like to reserve.";
    }
  }

  if (step === "when" || step === "review") {
    if (!values.date) errors.date = "Choose a date.";
    else if (!isISODate(values.date)) errors.date = "Enter a valid date.";
    else if (values.date < today) errors.date = "Choose a date from today onwards.";
    else if (values.date > addDays(today, MAX_DAYS_AHEAD)) errors.date = "Choose a date within the next two years.";

    if (!/^\d{2}:\d{2}/.test(values.time)) errors.time = "Choose a preferred time.";
    else if (values.time.slice(0, 5) < RESERVATION_HOURS.first || values.time.slice(0, 5) > RESERVATION_HOURS.last) {
      errors.time = `Choose a time from ${formatTime(RESERVATION_HOURS.first)} to ${formatTime(RESERVATION_HOURS.last)}.`;
    }
    else if (values.date === today && values.time.slice(0, 5) <= now.slice(0, 5)) {
      errors.time = "That time has already passed today. Choose a later time.";
    }

    // What was typed is kept as it is, so "2.5" or "-5" is pointed out, never quietly read as 25 or 5.
    const guests = parseGuests(values.guests);
    if (values.guests.trim() === "") errors.guests = "Enter the number of guests.";
    else if (guests === null) errors.guests = "Enter a whole number of guests.";
    else if (guests < 1) errors.guests = "Enter the number of guests.";
    else if (guests > MAX_GUESTS) {
      errors.guests = `For more than ${MAX_GUESTS.toLocaleString("en-PH")} guests, please contact us directly.`;
    }
  }

  if ((step === "event" || step === "review") && values.type === "event") {
    if (!values.eventChoice) errors.eventChoice = "Choose the kind of event, or “Not sure yet”.";
  }

  if (step === "details" || step === "review") {
    const name = values.fullName.trim();
    if (name.length < 2) errors.fullName = "Enter your full name.";
    else if (name.length > 160) errors.fullName = "Keep your name under 160 characters.";

    if (!values.phone.trim()) errors.phone = "Enter a contact number.";
    else if (!isValidPhone(values.phone)) errors.phone = "Enter a valid contact number, with 7 to 15 digits.";

    const email = values.email.trim();
    if (!email) errors.email = "Enter your email address.";
    else if (!emailPattern.test(email) || email.length > 254) errors.email = "Enter a valid email address.";

    if (values.requests.trim().length > MAX_REQUEST_LENGTH) {
      errors.requests = `Keep additional requests under ${MAX_REQUEST_LENGTH.toLocaleString("en-PH")} characters.`;
    }
  }

  return errors;
}

/** True for a step name that exists for this kind of reservation. */
export function isStep(value: string | null | undefined, type: ReservationValues["type"]): value is StepId {
  return stepsFor(type).includes(value as StepId);
}

/**
 * The step to show for the step named in the address. A guest cannot be further along than
 * their answers allow: arriving at a later step with an earlier one unfinished (a saved link,
 * Forward after the request was sent, a refresh that dropped the contact details) shows the
 * earliest unfinished step instead.
 */
export function reachableStep(
  requested: StepId,
  values: ReservationValues,
  today: string,
  now: string = nowTimeInManila(),
): StepId {
  const steps = stepsFor(values.type);
  const target = steps.includes(requested) ? requested : steps[0];
  for (const step of steps) {
    if (step === target) return target;
    if (Object.keys(validateStep(step, values, today, now)).length > 0) return step;
  }
  return target;
}

/** The step a field belongs to, used to send a guest back to the first problem found at review. */
export const fieldStep: Record<keyof ReservationValues, StepId> = {
  type: "type",
  date: "when",
  time: "when",
  guests: "when",
  eventChoice: "event",
  packageId: "event",
  fullName: "details",
  phone: "details",
  email: "details",
  requests: "details",
};
