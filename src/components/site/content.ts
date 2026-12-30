import { useBusinessSettings, useEventTypes, useGallery, useMenu } from "@/features/content/api";
import { eventStockImages, stockImages } from "@/lib/constants";
import { isBackendConfigured } from "@/lib/env";
import { dialNumber, displayNumber } from "@/lib/phone";
import type { EventType, OpeningHours } from "@/types/domain";

/**
 * The six celebrations the venue hosts, with the same neutral wording the
 * database is seeded with. Shown only while the site is not connected to a
 * database, so the pages still read as intended in a preview.
 */
const fallbackEventTypes: EventType[] = [
  [
    "weddings",
    "Weddings",
    "Ceremonies and receptions by the water.",
    "Say your vows and celebrate with the people who matter most, with the bay as your backdrop. Tell us about the day you have in mind and our team will help you plan each part of it.",
  ],
  [
    "birthday-celebrations",
    "Birthday Celebrations",
    "Milestones and yearly traditions, marked properly.",
    "From a first birthday to a seventieth, gather your guests for good food and an easy afternoon or evening by the bay.",
  ],
  [
    "anniversaries",
    "Anniversaries",
    "An evening set aside for the two of you, or for everyone who shared the years.",
    "Mark the years together with a quiet dinner for two or a gathering of family and friends.",
  ],
  [
    "corporate-gatherings",
    "Corporate Gatherings",
    "Company dinners, team days and client events.",
    "Bring your team or your clients together away from the office. Share your programme and headcount and we will arrange the space and the menu around it.",
  ],
  [
    "family-celebrations",
    "Family Celebrations",
    "Reunions, christenings, graduations and homecomings.",
    "A comfortable setting for the occasions that bring the whole family to one table.",
  ],
  [
    "private-events",
    "Private Events",
    "The venue arranged around your own occasion.",
    "Planning something that does not fit a category? Tell us what you have in mind and we will work out the details with you.",
  ],
].map(([slug, name, summary, description], index) => ({
  id: `preview-${slug}`,
  slug,
  name,
  summary,
  description,
  image_url: null,
  min_guests: null,
  max_guests: null,
  is_published: true,
  sort_order: (index + 1) * 10,
  created_at: new Date(0).toISOString(),
  updated_at: new Date(0).toISOString(),
}));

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
export const POLICIES_UPDATED = "December 30, 2026";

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

/** The photograph for a celebration: its own, or the bundled placeholder for that kind of event. */
export function eventImage(event: Pick<EventType, "image_url" | "slug">): string {
  return event.image_url || eventStockImages[event.slug] || stockImages.events;
}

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
