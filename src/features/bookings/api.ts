import { keepPreviousData, useQuery } from "@tanstack/react-query";
import type { CustomerLite } from "@/features/customers/api";
import { PAGE_SIZE } from "@/lib/constants";
import { unwrap, unwrapRequired } from "@/lib/errors";
import { qk } from "@/lib/query";
import { db } from "@/lib/db";
import { escapeFilter } from "@/lib/utils";
import type {
  Booking,
  BookingEvent,
  BookingSource,
  BookingStatus,
  EventPackage,
  EventType,
  ReservationType,
} from "@/types/domain";

/** A reservation with the names needed to show it in a list or on the calendar. */
export interface BookingRow extends Booking {
  event_type: Pick<EventType, "id" | "name" | "min_guests" | "max_guests"> | null;
  package: Pick<
    EventPackage,
    "id" | "name" | "price" | "price_basis" | "min_guests" | "max_guests" | "is_active"
  > | null;
  /** The sales transaction this reservation was converted into, if any. */
  sale: { id: string; reference: string; voided_at: string | null } | null;
}

/** A reservation as shown on its own page. */
export interface BookingDetail extends BookingRow {
  customer: CustomerLite | null;
  creator: { full_name: string } | null;
}

/** One entry of a reservation's history, with the staff member who caused it. */
export interface BookingTimelineEntry extends BookingEvent {
  actor: { full_name: string } | null;
}

const rowSelect =
  "*, event_type:event_types(id, name, min_guests, max_guests), package:event_packages(id, name, price, price_basis, min_guests, max_guests, is_active), sale:sales!bookings_sale_id_fkey(id, reference, voided_at)";

const detailSelect = `${rowSelect}, customer:customers(id, full_name, phone, email, is_sample), creator:profiles!created_by(full_name)`;

/** The most rows one request returns. Views that reach it say so rather than look complete. */
export const BOOKING_FETCH_LIMIT = 1000;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: string | null | undefined): value is string {
  return typeof value === "string" && UUID.test(value);
}

// ---------------------------------------------------------------------------
// Reading
// ---------------------------------------------------------------------------

/** Reservations dated from `from` to `to` inclusive, in date and time order. */
export async function fetchBookingsBetween(
  from: string,
  to: string,
  type: ReservationType | null = null,
): Promise<BookingRow[]> {
  let query = db
    .from("bookings")
    .select(rowSelect)
    .gte("event_date", from)
    .lte("event_date", to)
    .order("event_date")
    .order("start_time")
    .order("created_at")
    .limit(BOOKING_FETCH_LIMIT);
  if (type) query = query.eq("reservation_type", type);
  return (unwrap(await query) as BookingRow[] | null) ?? [];
}

export function useBookingsBetween(from: string, to: string, type: ReservationType | null = null) {
  return useQuery({
    queryKey: [...qk.bookings, "between", from, to, type],
    queryFn: () => fetchBookingsBetween(from, to, type),
    placeholderData: keepPreviousData,
  });
}

export interface BookingListParams {
  q: string;
  status: BookingStatus | null;
  type: ReservationType | null;
  /** Inclusive bounds on the reservation date; null leaves that side open. */
  from: string | null;
  to: string | null;
  /** Soonest first (upcoming) or latest first (history). */
  ascending: boolean;
  /** Zero-based page. */
  page: number;
}

export interface BookingListResult {
  rows: BookingRow[];
  total: number;
}

export async function fetchBookingList(params: BookingListParams): Promise<BookingListResult> {
  let query = db.from("bookings").select(rowSelect, { count: "exact" });
  const term = escapeFilter(params.q);
  if (term) {
    query = query.or(
      [
        `contact_name.ilike.%${term}%`,
        `contact_phone.ilike.%${term}%`,
        `contact_email.ilike.%${term}%`,
        `reference.ilike.%${term}%`,
      ].join(","),
    );
  }
  if (params.status) query = query.eq("status", params.status);
  if (params.type) query = query.eq("reservation_type", params.type);
  if (params.from) query = query.gte("event_date", params.from);
  if (params.to) query = query.lte("event_date", params.to);
  const start = params.page * PAGE_SIZE;
  const { data, error, count } = await query
    .order("event_date", { ascending: params.ascending })
    .order("start_time", { ascending: params.ascending })
    .order("created_at", { ascending: params.ascending })
    .range(start, start + PAGE_SIZE - 1);
  if (error) throw error;
  return { rows: (data as BookingRow[] | null) ?? [], total: count ?? 0 };
}

export function useBookingList(params: BookingListParams) {
  return useQuery({
    queryKey: [...qk.bookings, "list", params],
    queryFn: () => fetchBookingList(params),
    placeholderData: keepPreviousData,
  });
}

/** Reservations still waiting for an answer, the longest-waiting first. */
export async function fetchPendingBookings(): Promise<BookingListResult> {
  const { data, error, count } = await db
    .from("bookings")
    .select(rowSelect, { count: "exact" })
    .eq("status", "pending")
    .order("created_at", { ascending: true })
    .limit(200);
  if (error) throw error;
  return { rows: (data as BookingRow[] | null) ?? [], total: count ?? 0 };
}

export function usePendingBookings() {
  return useQuery({
    queryKey: [...qk.bookings, "pending"],
    queryFn: fetchPendingBookings,
    refetchInterval: 60_000,
  });
}

export function usePendingBookingCount() {
  return useQuery({
    queryKey: [...qk.bookings, "pending-count"],
    queryFn: async () => {
      const { count, error } = await db
        .from("bookings")
        .select("id", { count: "exact", head: true })
        .eq("status", "pending");
      if (error) throw error;
      return count ?? 0;
    },
    refetchInterval: 60_000,
  });
}

/** One reservation, or null when the id does not exist. */
export async function fetchBooking(id: string): Promise<BookingDetail | null> {
  if (!isUuid(id)) return null;
  const data = unwrap(await db.from("bookings").select(detailSelect).eq("id", id).maybeSingle());
  return (data as BookingDetail | null) ?? null;
}

export function useBooking(id: string | undefined) {
  return useQuery({
    queryKey: [...qk.bookings, "detail", id],
    queryFn: () => fetchBooking(id as string),
    enabled: Boolean(id),
  });
}

/** Everything that has happened to a reservation, newest first. */
export async function fetchBookingTimeline(bookingId: string): Promise<BookingTimelineEntry[]> {
  const query = db
    .from("booking_events")
    .select("*, actor:profiles!created_by(full_name)")
    .eq("booking_id", bookingId)
    .order("created_at", { ascending: false })
    .limit(500);
  return (unwrap(await query) as BookingTimelineEntry[] | null) ?? [];
}

export function useBookingTimeline(bookingId: string | undefined) {
  return useQuery({
    queryKey: [...qk.bookings, "timeline", bookingId],
    queryFn: () => fetchBookingTimeline(bookingId as string),
    enabled: isUuid(bookingId),
  });
}

/** A customer's reservations, latest date first. */
export async function fetchCustomerBookings(customerId: string, limit = 200): Promise<BookingListResult> {
  const { data, error, count } = await db
    .from("bookings")
    .select(rowSelect, { count: "exact" })
    .eq("customer_id", customerId)
    .order("event_date", { ascending: false })
    .order("start_time", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return { rows: (data as BookingRow[] | null) ?? [], total: count ?? 0 };
}

export function useCustomerBookings(customerId: string | undefined) {
  return useQuery({
    queryKey: [...qk.bookings, "customer", customerId],
    queryFn: () => fetchCustomerBookings(customerId as string),
    enabled: isUuid(customerId),
  });
}

// ---------------------------------------------------------------------------
// Writing. Staff may set only these columns; the reference, the amount paid,
// the linked transaction and the timeline are maintained by the database.
// ---------------------------------------------------------------------------

export interface BookingInput {
  customer_id: string;
  contact_name: string;
  contact_phone: string;
  contact_email: string | null;
  reservation_type: ReservationType;
  event_type_id: string | null;
  package_id: string | null;
  event_date: string;
  start_time: string;
  end_time: string | null;
  guest_count: number;
  special_requests: string | null;
  internal_notes: string | null;
  quoted_total: number | null;
  deposit_required: number;
  source: BookingSource;
}

export interface SavedBooking {
  id: string;
  reference: string;
}

export async function createBooking(input: BookingInput, status: "pending" | "confirmed"): Promise<SavedBooking> {
  return unwrapRequired(
    await db.from("bookings").insert({ ...input, status }).select("id, reference").single(),
    "reservation",
  ) as SavedBooking;
}

export async function updateBooking(id: string, patch: Partial<BookingInput>): Promise<SavedBooking> {
  return unwrapRequired(
    await db.from("bookings").update(patch).eq("id", id).select("id, reference").single(),
    "reservation",
  ) as SavedBooking;
}

/** Moves a reservation to another status. A reason is stored only for cancellations. */
export async function setBookingStatus(id: string, status: BookingStatus, reason?: string): Promise<SavedBooking> {
  return unwrapRequired(
    await db
      .from("bookings")
      .update({ status, cancelled_reason: status === "cancelled" ? (reason ?? "").trim() || null : null })
      .eq("id", id)
      .select("id, reference")
      .single(),
    "reservation",
  ) as SavedBooking;
}

/** Adds a staff note to the reservation's timeline. */
export async function addBookingNote(bookingId: string, text: string): Promise<void> {
  const { error } = await db
    .from("booking_events")
    .insert({ booking_id: bookingId, type: "note", description: text.trim() });
  if (error) throw error;
}

/** Deletes a reservation. Administrators only; refused by the database when payments or a transaction exist. */
export async function deleteBooking(id: string): Promise<void> {
  const { data, error } = await db.from("bookings").delete().eq("id", id).select("id");
  if (error) {
    const code = (error as { code?: string }).code;
    if (code === "23503" || /foreign key/i.test(error.message)) {
      throw new Error(
        "This reservation has payments or a sales transaction on record, so it cannot be deleted. Cancel it instead; its history stays intact.",
      );
    }
    throw error;
  }
  if (!data || data.length === 0) {
    throw new Error("The reservation was not deleted. Only an administrator can delete reservations.");
  }
}

/**
 * Turns a confirmed or completed reservation into one sales transaction and
 * returns the new transaction's id. Deposits already received are attached to
 * that transaction, not copied. Administrators only.
 */
export async function convertBookingToSale(bookingId: string): Promise<string> {
  const { data, error } = await db.rpc("convert_booking_to_sale", { p_booking_id: bookingId });
  if (error) throw error;
  return data as string;
}
