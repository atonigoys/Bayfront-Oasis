import { useQuery } from "@tanstack/react-query";
import { todayInManila } from "@/lib/dates";
import { isBackendConfigured } from "@/lib/env";
import { unwrap } from "@/lib/errors";
import { qk } from "@/lib/query";
import { db } from "@/lib/db";
import type {
  Announcement,
  BusinessSettings,
  EventPackage,
  EventType,
  GalleryImage,
  Product,
  ProductCategory,
  Testimonial,
} from "@/types/domain";
import {
  defaultBusinessSettings,
  defaultSiteContent,
  mergeContent,
  siteContentKeys,
  type SiteContentMap,
} from "./defaults";

/**
 * Read access to everything the public website shows. Row level security
 * returns only published rows to visitors; signed-in staff also receive
 * unpublished and sample rows, which the "published" flag below filters out
 * again wherever the site should look exactly as visitors see it.
 */

// --- Business settings -------------------------------------------------------

export async function fetchBusinessSettings(): Promise<BusinessSettings> {
  if (!isBackendConfigured) return defaultBusinessSettings;
  const data = unwrap(await db.from("business_settings").select("*").eq("id", 1).maybeSingle());
  if (!data) return defaultBusinessSettings;
  const row = data as BusinessSettings;
  return { ...row, opening_hours: Array.isArray(row.opening_hours) ? row.opening_hours : [] };
}

export function useBusinessSettings() {
  const query = useQuery({ queryKey: qk.settings, queryFn: fetchBusinessSettings, staleTime: 5 * 60_000 });
  return { ...query, settings: query.data ?? defaultBusinessSettings };
}

// --- Editable page copy ------------------------------------------------------

export async function fetchSiteContent(): Promise<SiteContentMap> {
  if (!isBackendConfigured) return defaultSiteContent;
  const rows = unwrap(await db.from("site_content").select("key, content")) as
    | { key: string; content: unknown }[]
    | null;
  const stored = new Map((rows ?? []).map((r) => [r.key, r.content]));
  const result = {} as Record<string, unknown>;
  for (const key of siteContentKeys) {
    result[key] = mergeContent(key, stored.get(key));
  }
  return result as unknown as SiteContentMap;
}

/** Page copy with defaults filled in. `content` is always usable, even while loading or offline. */
export function useSiteContent() {
  const query = useQuery({ queryKey: qk.siteContent, queryFn: fetchSiteContent, staleTime: 5 * 60_000 });
  /**
   * The photograph for a place on a page: the venue's own, or the bundled one when none has been
   * uploaded. While the page copy is still on its way the answer is not known yet, so nothing is
   * returned and the bundled photograph does not flash before the real one.
   */
  const photo = (own: string | null | undefined, bundled: string): string | null =>
    own || (query.isPending ? null : bundled);
  return { ...query, content: query.data ?? defaultSiteContent, photo };
}

// --- Events ------------------------------------------------------------------

export async function fetchEventTypes(options: { publishedOnly?: boolean } = {}): Promise<EventType[]> {
  if (!isBackendConfigured) return [];
  let q = db.from("event_types").select("*").order("sort_order").order("name");
  if (options.publishedOnly) q = q.eq("is_published", true);
  return (unwrap(await q) as EventType[] | null) ?? [];
}

export function useEventTypes(options: { publishedOnly?: boolean } = {}) {
  const publishedOnly = Boolean(options.publishedOnly);
  return useQuery({
    queryKey: [...qk.eventTypes, { publishedOnly }],
    queryFn: () => fetchEventTypes({ publishedOnly }),
    staleTime: 5 * 60_000,
  });
}

export async function fetchEventPackages(options: { activeOnly?: boolean } = {}): Promise<EventPackage[]> {
  if (!isBackendConfigured) return [];
  let q = db.from("event_packages").select("*").order("sort_order").order("name");
  if (options.activeOnly) q = q.eq("is_active", true);
  return (unwrap(await q) as EventPackage[] | null) ?? [];
}

export function useEventPackages(options: { activeOnly?: boolean } = {}) {
  const activeOnly = Boolean(options.activeOnly);
  return useQuery({
    queryKey: [...qk.packages, { activeOnly }],
    queryFn: () => fetchEventPackages({ activeOnly }),
    staleTime: 5 * 60_000,
  });
}

// --- Menu --------------------------------------------------------------------

export interface MenuCategory extends ProductCategory {
  products: Product[];
}

export async function fetchMenu(options: { publicOnly?: boolean } = {}): Promise<MenuCategory[]> {
  if (!isBackendConfigured) return [];
  let categoriesQuery = db.from("product_categories").select("*").order("sort_order").order("name");
  let productsQuery = db.from("products").select("*").order("sort_order").order("name");
  if (options.publicOnly) {
    categoriesQuery = categoriesQuery.eq("is_active", true);
    productsQuery = productsQuery.eq("is_published", true);
  }
  const [categories, products] = await Promise.all([categoriesQuery, productsQuery]);
  const categoryRows = (unwrap(categories) as ProductCategory[] | null) ?? [];
  const productRows = (unwrap(products) as Product[] | null) ?? [];
  const byCategory = new Map<string, Product[]>();
  for (const product of productRows) {
    const list = byCategory.get(product.category_id) ?? [];
    list.push(product);
    byCategory.set(product.category_id, list);
  }
  return categoryRows.map((category) => ({ ...category, products: byCategory.get(category.id) ?? [] }));
}

/** Categories with their products. `publicOnly` gives the menu as the website shows it. */
export function useMenu(options: { publicOnly?: boolean } = {}) {
  const publicOnly = Boolean(options.publicOnly);
  return useQuery({
    queryKey: [...qk.menu, { publicOnly }],
    queryFn: () => fetchMenu({ publicOnly }),
    staleTime: 60_000,
  });
}

// --- Gallery, testimonials, announcements ------------------------------------

export async function fetchGallery(options: { publishedOnly?: boolean } = {}): Promise<GalleryImage[]> {
  if (!isBackendConfigured) return [];
  let q = db.from("gallery_images").select("*").order("sort_order").order("created_at");
  if (options.publishedOnly) q = q.eq("is_published", true);
  return (unwrap(await q) as GalleryImage[] | null) ?? [];
}

export function useGallery(options: { publishedOnly?: boolean } = {}) {
  const publishedOnly = Boolean(options.publishedOnly);
  return useQuery({
    queryKey: [...qk.gallery, { publishedOnly }],
    queryFn: () => fetchGallery({ publishedOnly }),
    staleTime: 5 * 60_000,
  });
}

export async function fetchTestimonials(options: { publishedOnly?: boolean } = {}): Promise<Testimonial[]> {
  if (!isBackendConfigured) return [];
  let q = db.from("testimonials").select("*").order("sort_order").order("created_at");
  if (options.publishedOnly) q = q.eq("is_published", true);
  return (unwrap(await q) as Testimonial[] | null) ?? [];
}

export function useTestimonials(options: { publishedOnly?: boolean } = {}) {
  const publishedOnly = Boolean(options.publishedOnly);
  return useQuery({
    queryKey: [...qk.testimonials, { publishedOnly }],
    queryFn: () => fetchTestimonials({ publishedOnly }),
    staleTime: 5 * 60_000,
  });
}

export async function fetchAnnouncements(options: { currentOnly?: boolean } = {}): Promise<Announcement[]> {
  if (!isBackendConfigured) return [];
  const rows =
    (unwrap(await db.from("announcements").select("*").order("created_at", { ascending: false })) as
      | Announcement[]
      | null) ?? [];
  if (!options.currentOnly) return rows;
  const today = todayInManila();
  return rows.filter(
    (a) => a.is_published && (!a.starts_on || a.starts_on <= today) && (!a.ends_on || a.ends_on >= today),
  );
}

export function useAnnouncements(options: { currentOnly?: boolean } = {}) {
  const currentOnly = Boolean(options.currentOnly);
  return useQuery({
    queryKey: [...qk.announcements, { currentOnly }],
    queryFn: () => fetchAnnouncements({ currentOnly }),
    staleTime: 5 * 60_000,
  });
}
