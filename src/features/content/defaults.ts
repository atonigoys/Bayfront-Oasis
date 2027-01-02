// Loaded by the build as well as the website (scripts/prerender.ts), so imports here are relative and carry their file extension.
import { BRAND } from "../../lib/constants.ts";
import type { BusinessSettings, EventType } from "../../types/domain";

/**
 * Editable website copy, stored in the `site_content` table by key.
 * The defaults below are what the site shows if the backend cannot be reached, and
 * they fill any field a stored section leaves out. Text saved in the dashboard
 * (Website) always takes their place.
 */

export interface HomeHeroContent {
  title: string;
  tagline: string;
  description: string;
  primary_label: string;
  secondary_label: string;
  image_url: string | null;
}

export interface HomeIntroContent {
  heading: string;
  body: string;
  image_url: string | null;
}

export interface Highlight {
  title: string;
  body: string;
}

export interface AboutContent {
  heading: string;
  introduction: string;
  story_heading: string;
  /** The brand story. Left empty until the business writes it; the section stays hidden meanwhile. */
  story: string;
  philosophy_heading: string;
  philosophy: string;
  dining_heading: string;
  dining: string;
  highlights: Highlight[];
  image_url: string | null;
  secondary_image_url: string | null;
}

export interface SectionIntroContent {
  heading: string;
  body: string;
  image_url?: string | null;
  /** Events only: the heading of the events section on the home page, so it does not repeat the page's own. */
  home_heading?: string;
  /** Dining only: the short text of the dining section on the home page. Empty means the introduction above is used. */
  home_body?: string;
}

export interface SiteContentMap {
  home_hero: HomeHeroContent;
  home_intro: HomeIntroContent;
  about: AboutContent;
  events_intro: SectionIntroContent;
  dining_intro: SectionIntroContent;
  gallery_intro: SectionIntroContent;
  contact_intro: SectionIntroContent;
}

export type SiteContentKey = keyof SiteContentMap;

export const defaultSiteContent: SiteContentMap = {
  home_hero: {
    title: BRAND.name,
    tagline: "Eat, drink and celebrate *by the bay.*",
    description: "A beachside resto bar and events place in Cataingan, Masbate.",
    primary_label: "Discover Bayfront Oasis",
    secondary_label: "Reserve a Table",
    image_url: null,
  },
  home_intro: {
    heading: "Tables on the sand, *the bay in front of you.*",
    body: "Bayfront Oasis is a resto bar and events place in Cataingan, Masbate. Come for lunch or sunset drinks, or hold your next celebration here.",
    image_url: null,
  },
  about: {
    heading: "A warm welcome, *right on the bay.*",
    introduction:
      "Bayfront Oasis sits right on the water in Cataingan, Masbate. A quiet lunch, a drink as the light changes over the bay, the celebration a family has planned for months: each one gets the same warm welcome.",
    story_heading: "Our story",
    story: "",
    philosophy_heading: "The way we welcome you",
    philosophy:
      "To us, hospitality is attention. You should feel expected when you arrive and unhurried while you stay, whether you booked a table for two or the whole venue.",
    dining_heading: "At the table",
    dining:
      "The resto bar serves food and drinks through the day and into the evening. Book ahead for a table at sunset, or talk to us about a set menu for your group.",
    highlights: [
      { title: "On the waterfront", body: "The bay is the backdrop to every meal and every celebration." },
      {
        title: "Events place",
        body: "Room for weddings, birthdays, anniversaries, company gatherings and private occasions.",
      },
      { title: "Resto bar", body: "Food and drinks for an easy lunch, a long dinner or an evening out." },
    ],
    image_url: null,
    secondary_image_url: null,
  },
  events_intro: {
    heading: "Your celebration, *beside the bay.*",
    home_heading: "Hold your celebration *by the water.*",
    body: "Weddings, birthdays, reunions and company events. Choose your occasion and send us your date, and we'll tell you what's available.",
  },
  dining_intro: {
    heading: "Good food, *with the bay beside you.*",
    body: "Bring the family, meet friends for a cold drink, or book a table for two at sunset.",
    image_url: null,
  },
  gallery_intro: {
    heading: "See the place *for yourself.*",
    body: "The beach, the tables and the view across the bay.",
  },
  contact_intro: {
    heading: "We'd Love to *Welcome You.*",
    body: "Have a question, a date in mind, or a celebration to plan? Call us, find us on the map, or send a reservation request. We are happy to help.",
  },
};

export const siteContentKeys = Object.keys(defaultSiteContent) as SiteContentKey[];

export const defaultBusinessSettings: BusinessSettings = {
  id: 1,
  business_name: BRAND.name,
  legal_name: BRAND.legalName,
  logo_url: null,
  address: null,
  phone: null,
  email: null,
  facebook_url: null,
  instagram_url: null,
  map_url: null,
  opening_hours: [],
  tin: null,
  receipt_footer: null,
  reservations_enabled: true,
  reservation_notice: null,
  sample_data_loaded: false,
  updated_by: null,
  updated_at: new Date(0).toISOString(),
};

/**
 * Earlier built-in wording for a field. Stored text that still matches one of these was
 * never rewritten by the business, so it follows the current default; anything else the
 * business typed is kept exactly. This changes what is shown, never what is stored.
 */
const retiredDefaults: Partial<Record<SiteContentKey, Record<string, string[]>>> = {
  home_hero: { secondary_label: ["Reserve Your Experience"] },
};

/** Fills gaps in stored content with the defaults, so a partly edited section never renders blank. */
export function mergeContent<K extends SiteContentKey>(key: K, stored: unknown): SiteContentMap[K] {
  const base = defaultSiteContent[key];
  if (!stored || typeof stored !== "object") return base;
  const merged: Record<string, unknown> = { ...base };
  for (const [field, value] of Object.entries(stored as Record<string, unknown>)) {
    if (value === undefined) continue;
    if (typeof value === "string" && retiredDefaults[key]?.[field]?.includes(value)) continue;
    merged[field] = value;
  }
  return merged as unknown as SiteContentMap[K];
}

/**
 * The six celebrations the venue hosts, with the same neutral wording the
 * database is seeded with. Shown only while the site is not connected to a
 * database, so the pages still read as intended in a preview.
 */
export const fallbackEventTypes: EventType[] = [
  [
    "weddings",
    "Weddings",
    'Say "I do" with the bay behind you.',
    "Hold your ceremony, your reception or both beside the water. Tell us your date and guest count, and we'll help you plan the day.",
  ],
  [
    "birthday-celebrations",
    "Birthday Celebrations",
    "From first birthdays to seventieths.",
    "Bring family and friends together for good food by the bay. Tell us who's celebrating and how many are coming, and we'll help with the rest.",
  ],
  [
    "anniversaries",
    "Anniversaries",
    "Dinner for two, or a party for everyone.",
    "Keep it quiet with a table by the bay, or invite the people who've shared the years with you.",
  ],
  [
    "corporate-gatherings",
    "Corporate Gatherings",
    "Take the team out of the office.",
    "Hold your company dinner, team day or client event by the bay. Send us your program and headcount, and we'll arrange the space and menu around them.",
  ],
  [
    "family-celebrations",
    "Family Celebrations",
    "Reunions, christenings, graduations and homecomings.",
    "Get the whole family around one table, with good food and the bay beside you.",
  ],
  [
    "private-events",
    "Private Events",
    "Have something else in mind?",
    "Tell us what you're planning, when, and how many are coming. We'll work out the details with you.",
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
