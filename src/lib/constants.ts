import type {
  BookingSource,
  BookingStatus,
  ExpenseCategory,
  GalleryCategory,
  PaymentMethod,
  PaymentStatus,
  PriceBasis,
  ProductKind,
  ReservationType,
  SaleCategory,
  UserRole,
} from "@/types/domain";

export const BRAND = {
  name: "Bayfront Oasis",
  legalName: "Bayfront-Oasis Events Place & Resto Bar",
  tagline: "Where Memorable Moments Meet Exceptional Hospitality.",
  /** The full badge logo (transparent background). Its lettering is dark, so show it on a light surface. */
  logo: "/images/brand/logo.png",
  /** The round sunset scene from the logo, for small sizes: beside the name, and the browser tab. */
  emblem: "/images/brand/emblem.png",
  /** The "Bayfront-Oasis" name as drawn lettering (brown, gold leaf), and an ivory version for dark photographs. */
  wordmark: "/images/brand/wordmark.png",
  wordmarkLight: "/images/brand/wordmark-light.png",
} as const;

export const roleLabels: Record<UserRole, string> = {
  admin: "Administrator",
  staff: "Staff",
};

export const bookingStatusLabels: Record<BookingStatus, string> = {
  pending: "Pending",
  confirmed: "Confirmed",
  completed: "Completed",
  cancelled: "Cancelled",
};
export const bookingStatuses = Object.keys(bookingStatusLabels) as BookingStatus[];

export const reservationTypeLabels: Record<ReservationType, string> = {
  dining: "Dining",
  event: "Event",
};

/** The down payment that secures a reservation, in pesos, as stated in the policies. Staff enter it on each reservation. */
export const DOWN_PAYMENT_PESOS = 500;

/** The venue's Facebook page, for when none is set in the business settings. */
export const FACEBOOK_PAGE = "https://www.facebook.com/profile.php?id=61591684541021";

/** The first and last times a visitor can request on the website, every day. Staff can enter any time. */
export const RESERVATION_HOURS = { first: "10:00", last: "21:00" } as const;

/** From this many guests an event takes the whole venue. The database enforces it (private.event_is_exclusive). */
export const EXCLUSIVE_EVENT_GUESTS = 100;

export const bookingSourceLabels: Record<BookingSource, string> = {
  website: "Website",
  staff: "Entered by staff",
  phone: "Phone",
  walk_in: "Walk-in",
};

export const saleCategoryLabels: Record<SaleCategory, string> = {
  restaurant: "Restaurant",
  event: "Event",
  other: "Other",
};
export const saleCategories = Object.keys(saleCategoryLabels) as SaleCategory[];

export const paymentMethodLabels: Record<PaymentMethod, string> = {
  cash: "Cash",
  gcash: "GCash",
  bank_transfer: "Bank Transfer",
  other: "Other",
};
export const paymentMethods = Object.keys(paymentMethodLabels) as PaymentMethod[];

export const paymentStatusLabels: Record<PaymentStatus, string> = {
  paid: "Paid",
  partial: "Partially Paid",
  unpaid: "Unpaid",
  refunded: "Refunded",
};

/**
 * A sale with no priced items yet, such as a reservation converted without a
 * quoted total. The database calls it "paid" because nothing is owed.
 */
export function saleHasNoPrice(sale: { subtotal: number; payment_status: PaymentStatus }): boolean {
  return Number(sale.subtotal) === 0 && sale.payment_status === "paid";
}
export const NO_PRICE_LABEL = "No price set";

export const paymentStatuses = Object.keys(paymentStatusLabels) as PaymentStatus[];

export const expenseCategoryLabels: Record<ExpenseCategory, string> = {
  ingredients_supplies: "Ingredients and Supplies",
  utilities: "Utilities",
  payroll: "Payroll",
  maintenance: "Maintenance",
  event_preparation: "Event Preparation",
  equipment: "Equipment",
  operational: "Operational Expenses",
  miscellaneous: "Miscellaneous",
};
export const expenseCategories = Object.keys(expenseCategoryLabels) as ExpenseCategory[];

export const productKindLabels: Record<ProductKind, string> = {
  food: "Food",
  beverage: "Beverage",
  other: "Other",
};
export const productKinds = Object.keys(productKindLabels) as ProductKind[];

export const galleryCategoryLabels: Record<GalleryCategory, string> = {
  waterfront: "Waterfront views",
  interiors: "Restaurant interiors",
  dining: "Dining experiences",
  events: "Events and celebrations",
  venue: "Venue",
};
export const galleryCategories = Object.keys(galleryCategoryLabels) as GalleryCategory[];

/** The most photographs the gallery holds. The database enforces the same number. */
export const GALLERY_LIMIT = 100;

export const priceBasisLabels: Record<PriceBasis, string> = {
  per_event: "per event",
  per_guest: "per guest",
};

/**
 * Data series colours. The order is fixed and was validated for colour-vision
 * deficiency against a white chart surface; a series keeps its colour wherever
 * it appears, and a filter never repaints the survivors. Dark mode uses its own
 * steps of the same hues, checked the same way on the dark card (--chart-* in index.css).
 */
export const chartColors = {
  series: [
    "var(--chart-1, #0087a2)",
    "var(--chart-2, #c08a1e)",
    "var(--chart-3, #8a4490)",
    "var(--chart-4, #c2553a)",
    "var(--chart-5, #3b72bd)",
    "var(--chart-6, #5f8f2f)",
  ],
  grid: "var(--chart-grid, #eee7dc)",
  axis: "var(--chart-axis, #cfc4b4)",
  quiet: "var(--chart-quiet, #bdb3a6)",
  ink: "var(--chart-ink, #252525)",
  inkMuted: "var(--chart-ink-muted, #6e6257)",
  surface: "var(--chart-surface, #ffffff)",
} as const;

export const saleCategoryColors: Record<SaleCategory, string> = {
  restaurant: chartColors.series[0],
  event: chartColors.series[1],
  other: chartColors.series[2],
};

export const paymentMethodColors: Record<PaymentMethod, string> = {
  cash: chartColors.series[0],
  gcash: chartColors.series[1],
  bank_transfer: chartColors.series[2],
  other: chartColors.series[3],
};

/** Measures plotted together on the revenue charts. */
export const measureColors = {
  revenue: chartColors.series[0],
  collected: chartColors.series[1],
  expenses: chartColors.series[2],
} as const;

/**
 * Placeholder stock photography bundled with the site (see public/images/stock/README.md).
 * Used wherever the business has not uploaded its own image yet.
 */
export const stockImages = {
  hero: "/images/stock/hero-bay-sunset.jpg",
  intro: "/images/stock/venue-terrace.jpg",
  about: "/images/stock/venue-pavilion.jpg",
  aboutSecondary: "/images/stock/venue-interior.jpg",
  shore: "/images/stock/venue-shore.jpg",
  dining: "/images/stock/dining-table.jpg",
  diningPlate: "/images/stock/dining-plate.jpg",
  diningSpread: "/images/stock/dining-spread.jpg",
  bar: "/images/stock/bar-pour.jpg",
  events: "/images/stock/event-anniversary.jpg",
  bayMorning: "/images/stock/bay-morning.jpg",
  bayBeach: "/images/stock/bay-beach.jpg",
} as const;

/** The venue's own photograph for the Events page banner, used until one is chosen in the dashboard. */
export const eventsBannerImage = "/images/venue/event-night-party-stage.webp";

/** The venue's own photograph for the Gallery page banner, used until one is chosen in the dashboard. It is not one of the gallery's photographs, so the page does not show it twice. */
export const galleryBannerImage = "/images/venue/venue-garden-lights-night.webp";

/**
 * The venue's photographs the Gallery page banner moves through after the first. None of them is
 * in the gallery itself; one that is later added to it is left out of the banner.
 */
export const galleryBannerSlides = [
  "/images/venue/event-night-party-stage.webp",
  "/images/venue/dining-garden-table-setting.webp",
];

/** The venue's photograph of a table laid in the garden, shown with the words about the restaurant. */
export const diningTableImage = "/images/venue/dining-garden-table-setting.webp";

/** The venue's photograph of the tables by the water. */
export const waterfrontTablesImage = "/images/venue/waterfront-tables-by-the-bay.webp";


/**
 * The first of `candidates` that the page is not already showing, so one page never carries
 * the same photograph twice. When every one is already shown, the first is used.
 */
export function firstUnused(
  candidates: (string | null | undefined)[],
  shown: (string | null | undefined)[],
): string | null {
  const known = candidates.filter((src): src is string => Boolean(src));
  return known.find((src) => !shown.includes(src)) ?? known[0] ?? null;
}

export const eventStockImages: Record<string, string> = {
  weddings: "/images/stock/event-wedding.jpg",
  "birthday-celebrations": "/images/stock/event-birthday.jpg",
  anniversaries: "/images/stock/event-anniversary.jpg",
  // The venue's own photograph of the lounge at night, in place of a stock picture.
  "corporate-gatherings": "/images/venue/venue-lounge-night.webp",
  "family-celebrations": "/images/stock/event-family.jpg",
  "private-events": "/images/stock/event-private.jpg",
};

export function isStockImage(url: string | null | undefined): boolean {
  return !url || url.startsWith("/images/stock/");
}

export const PAGE_SIZE = 25;
