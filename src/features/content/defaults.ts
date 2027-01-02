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
    tagline: "Every Moment Deserves a *Beautiful Setting.*",
    description: "Where exceptional dining meets unforgettable celebrations by the bay.",
    primary_label: "Discover Bayfront Oasis",
    secondary_label: "Reserve a Table",
    image_url: null,
  },
  home_intro: {
    heading: "Right on the water, *made for gathering.*",
    body: "Bayfront Oasis is an events place and resto bar on the bay in Cataingan. Come for a long lunch or a drink at sunset, or bring everyone together for the day you have been planning.",
    image_url: null,
  },
  about: {
    heading: "More Than a Destination. *A Place to Belong.*",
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
    heading: "Celebrate Life's *Beautiful Moments.*",
    home_heading: "Celebrate Life's *Milestones.*",
    body: "From intimate gatherings to grand celebrations, make every occasion extraordinary at Bayfront Oasis. Choose your occasion below, then send an inquiry and our team will tell you what is available on your date.",
  },
  dining_intro: {
    heading: "Savor the Moment. *Stay for the View.*",
    body: "Good food, a cold drink and the bay beside your table. Come with family, with friends, or with the one person you most want to share it with.",
    image_url: null,
  },
  gallery_intro: {
    heading: "A Glimpse of the *Bayfront Experience.*",
    body: "Every corner has a story. Every moment becomes a memory.",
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
