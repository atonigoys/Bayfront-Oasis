import { BRAND } from "@/lib/constants";
import type { BusinessSettings } from "@/types/domain";

/**
 * Editable website copy, stored in the `site_content` table by key.
 * The defaults below match the starting content seeded in the database and are
 * what the site shows if the backend cannot be reached.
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
    tagline: BRAND.tagline,
    description:
      "Experience exceptional dining, meaningful celebrations, and unforgettable gatherings at Bayfront-Oasis Events Place & Resto Bar.",
    primary_label: "Explore Our Venue",
    secondary_label: "Reserve Your Experience",
    image_url: null,
  },
  home_intro: {
    heading: "A place by the bay for the table you share and the days you celebrate.",
    body: "Bayfront Oasis is an events place and resto bar on the waterfront. Come for a meal and stay for the sunset, or let us host the occasion you have been planning.",
    image_url: null,
  },
  about: {
    heading: "A welcoming place on the waterfront",
    introduction:
      "Bayfront-Oasis Events Place & Resto Bar is a waterfront destination for dining and special occasions. It is one address for an unhurried meal, a drink as the light changes over the bay, and the celebrations that families and companies plan months ahead.",
    story_heading: "Our story",
    story: "",
    philosophy_heading: "How we host",
    philosophy:
      "We believe hospitality is attention. Guests should feel expected when they arrive and unhurried while they stay, whether they have booked a table for two or the whole venue.",
    dining_heading: "The dining experience",
    dining:
      "The resto bar serves food and drinks through the day and into the evening. Reserve a table ahead for sunset, or speak to us about set menus for a group.",
    highlights: [
      { title: "On the waterfront", body: "A setting beside the bay for meals and celebrations alike." },
      {
        title: "Events place",
        body: "Space for weddings, birthdays, anniversaries, corporate gatherings and private events.",
      },
      { title: "Resto bar", body: "Food and drinks for an easy lunch, dinner, or an evening out." },
    ],
    image_url: null,
    secondary_image_url: null,
  },
  events_intro: {
    heading: "Events and celebrations",
    body: "Choose the kind of occasion you are planning to see how we can host it. Packages and pricing are arranged with our team, so send an inquiry and we will reply with what is available for your date.",
  },
  dining_intro: {
    heading: "Restaurant and bar",
    body: "Our menu, by category. Availability is updated by our team through the day.",
    image_url: null,
  },
  gallery_intro: {
    heading: "Gallery",
    body: "The bay, the rooms, the table and the celebrations held here.",
  },
  contact_intro: {
    heading: "Visit or get in touch",
    body: "For reservations, event inquiries and anything else, reach us through the details below or send a reservation request online.",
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

/** Fills gaps in stored content with the defaults, so a partly edited section never renders blank. */
export function mergeContent<K extends SiteContentKey>(key: K, stored: unknown): SiteContentMap[K] {
  const base = defaultSiteContent[key];
  if (!stored || typeof stored !== "object") return base;
  const merged: Record<string, unknown> = { ...base };
  for (const [field, value] of Object.entries(stored as Record<string, unknown>)) {
    if (value !== undefined) merged[field] = value;
  }
  return merged as unknown as SiteContentMap[K];
}
