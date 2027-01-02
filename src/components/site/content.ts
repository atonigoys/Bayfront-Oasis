import { useBusinessSettings, useEventTypes, useGallery, useMenu } from "@/features/content/api";
import { fallbackEventTypes } from "@/features/content/defaults";
import { isBackendConfigured } from "@/lib/env";
import { dialNumber, displayNumber } from "@/lib/phone";
import type { OpeningHours } from "@/types/domain";

/** Published event types as visitors see them, with a built-in set while no database is connected. */
export function useSiteEventTypes() {
  const query = useEventTypes({ publishedOnly: true });
  if (!isBackendConfigured) {
    return { eventTypes: fallbackEventTypes, isPending: false, isError: false, error: null, refetch: () => undefined };
  }
  return {
    eventTypes: query.data ?? [],
    isPending: query.isPending,
    isError: query.isError,
    error: query.error as unknown,
    refetch: () => void query.refetch(),
  };
}

/**
 * The three places a visitor can be sent to act, with the one label each carries
 * everywhere on the website.
 */
export const actions = {
  table: { label: "Reserve a Table", to: "/reserve?type=dining" },
  event: { label: "Plan an Event", to: "/reserve?type=event" },
  status: { label: "Check a Reservation", to: "/reservation" },
} as const;

/** The policies on the Policies page, in the order they are shown there and listed in the footer. */
export const policies = [
  { id: "reservation-policy", label: "Reservation policy", to: "/policies#reservation-policy" },
  { id: "privacy", label: "Privacy policy", to: "/policies#privacy" },
  { id: "terms", label: "Terms of use", to: "/policies#terms" },
] as const;

export type PolicyId = (typeof policies)[number]["id"];

/** The date the policies were last changed. Update it whenever their wording changes. */
export const POLICIES_UPDATED = "December 31, 2026";

/** True once at least one menu item is published. Links to the menu wait for this. */
export function useHasMenu(): boolean {
  const menu = useMenu({ publicOnly: true });
  return (menu.data ?? []).some((category) => category.products.length > 0);
}

/** True once at least one gallery photograph is published. Links to the gallery wait for this. */
export function useHasGallery(): boolean {
  const gallery = useGallery({ publishedOnly: true });
  return (gallery.data ?? []).length > 0;
}

export { eventImage } from "@/lib/seo";

/** "For 50 to 200 guests", "Up to 200 guests", "From 50 guests", or null when no capacity is set. */
export function guestRange(min: number | null | undefined, max: number | null | undefined): string | null {
  const format = (n: number) => n.toLocaleString("en-PH");
  if (min && max) return min === max ? `For ${format(min)} guests` : `For ${format(min)} to ${format(max)} guests`;
  if (max) return `Up to ${format(max)} guests`;
  if (min) return `From ${format(min)} guests`;
  return null;
}

export interface ContactInfo {
  address: string | null;
  phone: string | null;
  phoneHref: string | null;
  email: string | null;
  hours: OpeningHours[];
  mapUrl: string | null;
  facebookUrl: string | null;
  instagramUrl: string | null;
  /** True when at least one way to reach or find the venue has been entered. */
  hasAny: boolean;
}

function clean(value: string | null | undefined): string | null {
  const trimmed = (value ?? "").trim();
  return trimmed === "" ? null : trimmed;
}

function safeUrl(value: string | null | undefined): string | null {
  const trimmed = clean(value);
  return trimmed && /^https?:\/\//i.test(trimmed) ? trimmed : null;
}

/** The venue's contact details, with anything not yet entered left out. */
export function useContactInfo(): ContactInfo {
  const { settings } = useBusinessSettings();
  const dialable = dialNumber(settings.phone);
  const phone = displayNumber(settings.phone);
  const hours = (settings.opening_hours ?? []).filter(
    (row) => row && typeof row.label === "string" && typeof row.hours === "string" && row.label.trim() && row.hours.trim(),
  );
  const info = {
    address: clean(settings.address),
    phone,
    phoneHref: dialable ? `tel:${dialable}` : null,
    email: clean(settings.email),
    hours,
    mapUrl: safeUrl(settings.map_url),
    facebookUrl: safeUrl(settings.facebook_url),
    instagramUrl: safeUrl(settings.instagram_url),
  };
  return {
    ...info,
    hasAny: Boolean(
      info.address || info.phone || info.email || info.hours.length || info.mapUrl || info.facebookUrl || info.instagramUrl,
    ),
  };
}
