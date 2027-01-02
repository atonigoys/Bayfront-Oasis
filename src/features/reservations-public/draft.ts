import type { EventPackage, EventType } from "@/types/domain";
import type { BookingRequestResult } from "./api";
import { emptyReservation, type ReservationValues } from "./wizard";

/**
 * The unfinished reservation request, kept while the guest moves between the steps, uses the
 * browser's Back and Forward buttons, or leaves the form and comes back in the same tab.
 *
 * Everything is held in this page's memory. The guest's name, phone number, email address and
 * requests are never written to browser storage or put in the address. Only what was chosen
 * (kind of reservation, date, time, number of guests, event and package) is also kept in the
 * tab's session storage, so a refresh does not start those from nothing; it goes when the tab closes.
 */

const CHOICES_KEY = "bayfront.reserve.choices";
/** An earlier version kept the whole draft here, contact details included. It is removed on sight. */
const RETIRED_KEY = "bayfront.reserve.draft";

/** The answers that say nothing about who the guest is. Only these may be written to storage. */
export const storedFields = ["type", "date", "time", "guests", "eventChoice", "packageId"] as const;

let draft: ReservationValues | null = null;
/** History entries whose link (?type=…&event=…) has already been taken up, so going Back to one does not undo later changes. */
const linksApplied = new Set<string>();

function storage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.sessionStorage;
  } catch {
    // Storage can be switched off; the form still works without it.
    return null;
  }
}

function storedChoices(): Partial<ReservationValues> {
  const store = storage();
  if (!store) return {};
  try {
    store.removeItem(RETIRED_KEY);
    const saved = JSON.parse(store.getItem(CHOICES_KEY) ?? "null") as Record<string, unknown> | null;
    if (!saved || typeof saved !== "object") return {};
    const kept: Record<string, string> = {};
    for (const field of storedFields) {
      if (typeof saved[field] === "string") kept[field] = saved[field];
    }
    if (kept.type !== undefined && kept.type !== "" && kept.type !== "dining" && kept.type !== "event") return {};
    return kept as Partial<ReservationValues>;
  } catch {
    return {};
  }
}

/** The request as it stands: from memory, or after a refresh the choices kept for this tab. */
export function readDraft(): ReservationValues {
  draft ??= { ...emptyReservation, ...storedChoices() };
  return draft;
}

export function writeDraft(values: ReservationValues): void {
  draft = values;
  const store = storage();
  if (!store) return;
  try {
    const choices: Record<string, string> = {};
    for (const field of storedFields) choices[field] = values[field];
    store.setItem(CHOICES_KEY, JSON.stringify(choices));
  } catch {
    // Storage can be full; the form still works without it.
  }
}

/** Forgets the request, in memory and in storage. Done as soon as a request has been sent. */
export function clearDraft(): void {
  draft = { ...emptyReservation };
  try {
    storage()?.removeItem(CHOICES_KEY);
    storage()?.removeItem(RETIRED_KEY);
  } catch {
    // Nothing to remove.
  }
}

/** What a link to the form asks for: /reserve?type=dining, /reserve?type=event&event=weddings, or a package. Null for a plain link. */
export function linkChoices(params: URLSearchParams): Pick<ReservationValues, "type" | "eventChoice" | "packageId"> | null {
  const type = params.get("type");
  const event = params.get("event")?.trim() ?? "";
  const packageId = params.get("package")?.trim() ?? "";
  if (type === "dining") return { type: "dining", eventChoice: "", packageId: "" };
  if (type === "event" || event || packageId) return { type: "event", eventChoice: event, packageId };
  return null;
}

/**
 * The request to show on arriving at the form. A link that names what to reserve sets the kind
 * of reservation (and the event or package) and leaves everything else the guest has entered.
 * It is taken up once per history entry, and not when the guest comes Back to it with a request
 * already under way, so Back and Forward never undo what was changed afterwards.
 */
export function openDraft(entryKey: string, params: URLSearchParams, cameBack: boolean): ReservationValues {
  const underWay = draft !== null;
  const current = readDraft();
  const link = linkChoices(params);
  if (!link || linksApplied.has(entryKey)) return current;
  linksApplied.add(entryKey);
  if (cameBack && underWay) return current;
  const next: ReservationValues = {
    ...current,
    type: link.type,
    // A link to "an event" in general keeps an event already chosen.
    eventChoice: link.type === "dining" ? "" : link.eventChoice || (link.packageId ? "" : current.eventChoice),
    packageId: link.type === "dining" ? "" : link.packageId || (link.eventChoice ? "" : current.packageId),
  };
  writeDraft(next);
  return next;
}

/** A request that has been sent: what came back, and what was sent, for the confirmation page. */
export interface SentRequest {
  booking: BookingRequestResult;
  values: ReservationValues;
  event: EventType | null;
  eventPackage: EventPackage | null;
}

let sent: SentRequest | null = null;

/** Keeps the confirmation for this visit (in memory only), so Forward can show it again. */
export function rememberSent(request: SentRequest): void {
  sent = request;
}

export function readSent(): SentRequest | null {
  return sent;
}

export function clearSent(): void {
  sent = null;
}

/** For tests: as if the page had just been opened. */
export function forgetEverything(): void {
  draft = null;
  sent = null;
  linksApplied.clear();
}
