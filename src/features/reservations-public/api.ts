import { db } from "@/lib/db";
import type { BookingStatus, PublicBookingStatus, ReservationType } from "@/types/domain";

/** What a guest sends from the website. Mirrors the parameters of `create_booking_request`. */
export interface BookingRequestInput {
  fullName: string;
  phone: string;
  email: string;
  reservationType: ReservationType;
  /** YYYY-MM-DD, in Manila. */
  date: string;
  /** HH:MM, 24-hour. */
  time: string;
  guestCount: number;
  eventTypeId: string | null;
  packageId: string | null;
  specialRequests: string;
}

/** What the database returns once the request is stored. */
export interface BookingRequestResult {
  reference: string;
  status: BookingStatus;
  reservation_type: ReservationType;
  event_date: string;
  start_time: string;
  guest_count: number;
  contact_name: string;
  contact_email: string | null;
}

/**
 * Stores a reservation request as a pending booking. The database validates
 * every field again and answers with a message written for the guest.
 */
export async function createBookingRequest(input: BookingRequestInput): Promise<BookingRequestResult> {
  const isEvent = input.reservationType === "event";
  const { data, error } = await db.rpc("create_booking_request", {
    p_full_name: input.fullName.trim(),
    p_phone: input.phone.trim(),
    p_email: input.email.trim(),
    p_reservation_type: input.reservationType,
    p_event_date: input.date,
    p_start_time: input.time,
    p_guest_count: input.guestCount,
    p_event_type_id: isEvent ? input.eventTypeId : null,
    p_package_id: isEvent ? input.packageId : null,
    p_special_requests: input.specialRequests.trim() || null,
  });
  if (error) throw error;
  if (!data || typeof data !== "object" || typeof (data as BookingRequestResult).reference !== "string") {
    throw new Error("The request was sent, but no reference came back. Please contact us to confirm it was received.");
  }
  return data as BookingRequestResult;
}

/**
 * Looks up a reservation by its reference plus the email or phone number it
 * was made with. Returns null when nothing matches both.
 */
export async function fetchBookingStatus(reference: string, contact: string): Promise<PublicBookingStatus | null> {
  const { data, error } = await db.rpc("get_booking_status", {
    p_reference: reference.trim(),
    p_contact: contact.trim(),
  });
  if (error) throw error;
  if (!data || typeof data !== "object") return null;
  const row = data as PublicBookingStatus;
  return { ...row, timeline: Array.isArray(row.timeline) ? row.timeline : [] };
}

// ---------------------------------------------------------------------------
// Rules shared by the form, kept in step with create_booking_request
// ---------------------------------------------------------------------------

export const MAX_GUESTS = 2000;
export const MAX_REQUEST_LENGTH = 2000;
/** Requests are accepted for dates up to two years ahead. */
export const MAX_DAYS_AHEAD = 730;

/**
 * An email address with a well-formed domain: labels of letters, digits and hyphens joined by
 * single dots, none starting or ending with a hyphen, and a last part of two or more characters
 * that starts with a letter. So "x@y..com", "x@.com", "x@y" and "x@-y.com" are refused, while
 * plus signs and subdomains ("ana+bayfront@mail.example.com.ph") are accepted. The database
 * applies the same rule (private.is_valid_email).
 */
export const emailPattern =
  /^[^@\s]+@(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])$/;

export function phoneDigits(value: string): string {
  return value.replace(/\D/g, "");
}

export function isValidPhone(value: string): boolean {
  const digits = phoneDigits(value);
  return digits.length >= 7 && digits.length <= 15 && value.trim().length <= 40;
}
