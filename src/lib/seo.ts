// What each public page says about itself in its <head>: title, description and picture.
//
// Two things read this file, so they cannot drift apart:
//   - the pages, through usePageMeta, while someone is browsing; and
//   - the build (scripts/prerender.ts), which writes an HTML file for every public page with
//     these details already in it, for link previews and search engines that do not run
//     JavaScript.
//
// It is loaded by the build as well as the website, so it imports with relative paths and
// file extensions, and uses nothing from the browser.
import type { SiteContentMap } from "../features/content/defaults";
import type { EventType, GalleryImage } from "../types/domain";
import { BRAND, eventsBannerImage, eventStockImages, stockImages } from "./constants.ts";

/** The address the site is published at. Canonical links and link previews are written with it. */
export const SITE_ORIGIN = "https://bayfront-oasis.vercel.app";

/** The description used by pages that do not give their own. */
export const DEFAULT_DESCRIPTION =
  "Bayfront Oasis is an events place and resto bar on the bay in Cataingan, Masbate. Reserve a table by the water or plan your celebration with us.";

/** The text of the browser tab. Leave the title empty on the home page. */
export function fullTitle(title?: string | null): string {
  return title ? `${title} · ${BRAND.name}` : `${BRAND.name} · Events Place & Resto Bar`;
}

/** One or two sentences of plain text: no gold-emphasis asterisks, no line breaks, not too long for a search result. */
export function plainDescription(text: string | null | undefined): string {
  const flat = (text?.trim() || DEFAULT_DESCRIPTION).replace(/\*/g, "").replace(/\s+/g, " ").trim();
  if (flat.length <= 170) return flat;
  const cut = flat.slice(0, 168);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), 120))}…`;
}

/** The photograph for a celebration: its own, or the bundled placeholder for that kind of event. */
export function eventImage(event: Pick<EventType, "image_url" | "slug">): string {
  return event.image_url || eventStockImages[event.slug] || stockImages.events;
}

/** The photograph that opens the gallery: the one chosen for it, else the first waterfront photograph, else the first of any kind. */
export function galleryLead(
  content: SiteContentMap,
  images: Pick<GalleryImage, "image_url" | "category">[],
): string {
  return (
    content.gallery_intro.image_url ||
    (images.find((image) => image.category === "waterfront") ?? images[0])?.image_url ||
    stockImages.bayMorning
  );
}

export interface PageHead {
  /** Empty on the home page. */
  title: string | null;
  description: string | null;
}

/** Title and description of each page, as the pages pass them to usePageMeta. */
export const pageHeads = {
  home: (content: SiteContentMap): PageHead => ({ title: null, description: content.home_hero.description }),
  about: (content: SiteContentMap): PageHead => ({ title: "About", description: content.about.introduction }),
  events: (content: SiteContentMap): PageHead => ({ title: "Events and celebrations", description: content.events_intro.body }),
  event: (event: Pick<EventType, "name" | "summary" | "description">): PageHead => ({
    title: event.name,
    description: event.summary || event.description,
  }),
  dining: (content: SiteContentMap): PageHead => ({ title: "Restaurant and bar", description: content.dining_intro.body }),
  gallery: (content: SiteContentMap): PageHead => ({ title: "Gallery", description: content.gallery_intro.body }),
  contact: (content: SiteContentMap): PageHead => ({ title: "Contact", description: content.contact_intro.body }),
  reserve: (): PageHead => ({
    title: "Reserve",
    description:
      "Send a reservation request for a table or an event at Bayfront Oasis. It stays pending until our team confirms it.",
  }),
  reservation: (): PageHead => ({
    title: "Check a reservation",
    description: "Use your reference with your email or phone number to see where your reservation request stands.",
  }),
  policies: (): PageHead => ({
    title: "Policies",
    description: "The reservation policy, privacy policy and terms of use for Bayfront Oasis.",
  }),
} as const;

/** How the photograph that opens a page is laid out, which decides the copy of it a browser should fetch first. */
export type LeadLayout = "home" | "banner" | "event";

/**
 * The sizes of the opening photograph in each layout. The pages use these for the picture
 * itself and the build uses them to ask the browser to start fetching it straight away.
 */
/** The name written across the home page's opening photograph: the picture, and how wide it is shown. */
export const homeWordmark = {
  src: BRAND.wordmarkLight,
  sizes: "(min-width: 1024px) 640px, (min-width: 640px) 416px, 272px",
} as const;

export const leadLayouts = {
  /** The home page: the whole screen. An upright crop on a phone held upright. */
  home: { tallMedia: "(max-aspect-ratio: 2/3)", tallSizes: "67vh", wideSizes: "max(100vw, 178vh)" },
  /** The banner of a main page: the full width, about three quarters of the screen high. */
  banner: { tallMedia: "(max-width: 639px)", tallSizes: "100vw", wideSizes: "max(100vw, 136vh)" },
  /** The photograph on an event's own page, inside the page margins. */
  event: { tallMedia: null, tallSizes: null, wideSizes: "(min-width: 1360px) 1280px, 100vw" },
} as const;

export interface PublicPage extends PageHead {
  /** The page's address on the site, for example "/events/weddings". */
  path: string;
  /** The picture shown with a shared link to the page: a path on this site, or a full address. */
  image: string;
  /** Set when the page opens with that picture, so the browser can start fetching it early. */
  lead?: LeadLayout;
  /** Pages that are a tool, not something to find in a search. They still get their own details. */
  listed: boolean;
}

/**
 * Every public page with its own address, and what its HTML should say. `events` are the
 * published celebrations; each has its own page.
 */
export function publicPages(
  content: SiteContentMap,
  events: Pick<EventType, "slug" | "name" | "summary" | "description" | "image_url">[],
  gallery: Pick<GalleryImage, "image_url" | "category">[],
): PublicPage[] {
  const homeImage = content.home_hero.image_url || stockImages.hero;
  return [
    { path: "/", ...pageHeads.home(content), image: homeImage, lead: "home", listed: true },
    { path: "/about", ...pageHeads.about(content), image: content.about.image_url || stockImages.about, lead: "banner", listed: true },
    { path: "/events", ...pageHeads.events(content), image: content.events_intro.image_url || eventsBannerImage, lead: "banner", listed: true },
    ...events.map(
      (event): PublicPage => ({ path: `/events/${event.slug}`, ...pageHeads.event(event), image: eventImage(event), lead: "event", listed: true }),
    ),
    { path: "/dining", ...pageHeads.dining(content), image: content.dining_intro.image_url || stockImages.diningSpread, lead: "banner", listed: true },
    { path: "/gallery", ...pageHeads.gallery(content), image: galleryLead(content, gallery), lead: "banner", listed: gallery.length > 0 },
    { path: "/contact", ...pageHeads.contact(content), image: homeImage, listed: true },
    { path: "/reserve", ...pageHeads.reserve(), image: homeImage, listed: true },
    { path: "/reservation", ...pageHeads.reservation(), image: homeImage, listed: false },
    { path: "/policies", ...pageHeads.policies(), image: homeImage, listed: true },
  ];
}
