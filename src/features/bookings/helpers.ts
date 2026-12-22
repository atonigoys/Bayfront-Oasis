import { formatPeso, fromCentavos, toCentavos } from "@/lib/money";
import { plural } from "@/lib/utils";
import type { Booking, BookingStatus, EventPackage, EventType } from "@/types/domain";
import type { BookingRow } from "./api";

/** quoted total − amount received, or null when no price has been agreed yet. */
export function remainingBalance(booking: Pick<Booking, "quoted_total" | "amount_paid">): number | null {
  if (booking.quoted_total === null || booking.quoted_total === undefined) return null;
  return fromCentavos(Math.max(toCentavos(booking.quoted_total) - toCentavos(booking.amount_paid), 0));
}

/** What is still needed to meet the required deposit. Zero when none is required or it has been met. */
export function depositShortfall(booking: Pick<Booking, "deposit_required" | "amount_paid">): number {
  return fromCentavos(Math.max(toCentavos(booking.deposit_required) - toCentavos(booking.amount_paid), 0));
}

export interface DepositState {
  label: string;
  /** "due" needs attention; "met" is settled; "none" is neutral information. */
  kind: "due" | "partial" | "met" | "none" | "converted";
}

/** One line describing where a reservation's deposit stands. */
export function depositState(
  booking: Pick<Booking, "deposit_required" | "amount_paid" | "quoted_total" | "sale_id" | "status">,
): DepositState {
  if (booking.sale_id) return { label: "On the sales transaction", kind: "converted" };
  const paid = Number(booking.amount_paid) || 0;
  const required = Number(booking.deposit_required) || 0;
  if (required > 0) {
    if (paid >= required) return { label: `Deposit received (${formatPeso(paid)})`, kind: "met" };
    if (paid > 0) return { label: `${formatPeso(paid)} of ${formatPeso(required)} deposit`, kind: "partial" };
    if (booking.status === "cancelled") return { label: "No deposit received", kind: "none" };
    return { label: `Deposit due: ${formatPeso(required)}`, kind: "due" };
  }
  if (paid > 0) return { label: `${formatPeso(paid)} received`, kind: "met" };
  return { label: "No deposit required", kind: "none" };
}

/** "50 to 120 guests", "up to 80 guests", "from 30 guests", or null when no limits are set. */
export function capacityText(min: number | null | undefined, max: number | null | undefined): string | null {
  if (min && max) return min === max ? plural(max, "guest") : `${min.toLocaleString("en-PH")} to ${plural(max, "guest")}`;
  if (max) return `up to ${plural(max, "guest")}`;
  if (min) return `from ${plural(min, "guest")}`;
  return null;
}

type Capacity = Pick<EventType, "name" | "min_guests" | "max_guests"> | Pick<EventPackage, "name" | "min_guests" | "max_guests">;

/**
 * A caution when the guest count falls outside the stated capacity of the
 * package (checked first) or the event type. Never blocks saving.
 */
export function capacityWarning(
  guests: number | null,
  pkg: Capacity | null | undefined,
  eventType: Capacity | null | undefined,
): string | null {
  if (!guests || guests < 1) return null;
  for (const [source, what] of [
    [pkg, "package"],
    [eventType, "event type"],
  ] as const) {
    if (!source) continue;
    const range = capacityText(source.min_guests, source.max_guests);
    if (!range) continue;
    if (source.min_guests && guests < source.min_guests) {
      return `${plural(guests, "guest")} is below the ${what} "${source.name}", which is set for ${range}.`;
    }
    if (source.max_guests && guests > source.max_guests) {
      return `${plural(guests, "guest")} is above the ${what} "${source.name}", which is set for ${range}.`;
    }
  }
  return null;
}

export interface PackageQuote {
  amount: number;
  /** How the figure was worked out, for display beside it. */
  explanation: string;
}

/** The package price applied to a guest count, or null when the package has no set price. */
export function packageQuote(
  pkg: Pick<EventPackage, "price" | "price_basis"> | null | undefined,
  guests: number | null,
): PackageQuote | null {
  if (!pkg || pkg.price === null || pkg.price === undefined) return null;
  if (pkg.price_basis === "per_guest") {
    if (!guests || guests < 1) return null;
    const amount = fromCentavos(toCentavos(pkg.price) * guests);
    return { amount, explanation: `${formatPeso(pkg.price)} per guest × ${plural(guests, "guest")} = ${formatPeso(amount)}` };
  }
  return { amount: Number(pkg.price), explanation: `${formatPeso(pkg.price)} per event` };
}

/** "Wedding · Garden package", "Dining", "Event". */
export function bookingKind(booking: Pick<BookingRow, "reservation_type" | "event_type" | "package">): string {
  if (booking.reservation_type === "dining") return "Dining";
  const parts = [booking.event_type?.name, booking.package?.name].filter(Boolean);
  return parts.length > 0 ? parts.join(" · ") : "Event";
}

/** Statuses a reservation may move to from where it is now. */
export function nextStatuses(booking: Pick<Booking, "status" | "sale_id">): BookingStatus[] {
  // Once a sales transaction exists the reservation can no longer go back to pending or be cancelled.
  const converted = Boolean(booking.sale_id);
  switch (booking.status) {
    case "pending":
      return ["confirmed", "cancelled"];
    case "confirmed":
      return converted ? ["completed"] : ["completed", "cancelled"];
    case "completed":
      return ["confirmed"];
    case "cancelled":
      return ["pending"];
  }
}

/** Tallies for a set of reservations. Cancelled ones are counted apart, never in the totals. */
export function tally(rows: Pick<Booking, "status" | "guest_count">[]): {
  reservations: number;
  guests: number;
  cancelled: number;
} {
  let reservations = 0;
  let guests = 0;
  let cancelled = 0;
  for (const row of rows) {
    if (row.status === "cancelled") cancelled += 1;
    else {
      reservations += 1;
      guests += row.guest_count;
    }
  }
  return { reservations, guests, cancelled };
}
