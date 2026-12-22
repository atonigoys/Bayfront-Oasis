import type { SiteContentKey, SiteContentMap } from "@/features/content/defaults";
import { isStockImage } from "@/lib/constants";
import { unwrapRequired } from "@/lib/errors";
import { removeUploadedImage, uploadImage, type UploadedImage } from "@/lib/images";
import { qk, queryClient } from "@/lib/query";
import { db } from "@/lib/db";
import { blankToNull } from "@/lib/utils";
import type {
  Announcement,
  BusinessSettings,
  GalleryCategory,
  GalleryImage,
  OpeningHours,
  Testimonial,
} from "@/types/domain";

/**
 * Writes for the website content the dashboard manages. Every function
 * refreshes the query the public website reads, so a saved change is live
 * on the site as soon as the save returns.
 */

// --- Page copy ---------------------------------------------------------------

export async function saveSiteContent<K extends SiteContentKey>(key: K, content: SiteContentMap[K]): Promise<void> {
  const { error } = await db.from("site_content").upsert({ key, content }, { onConflict: "key" });
  if (error) throw error;
  queryClient.setQueryData<SiteContentMap>(qk.siteContent, (previous) =>
    previous ? { ...previous, [key]: content } : previous,
  );
  await queryClient.invalidateQueries({ queryKey: qk.siteContent });
}

// --- Business settings -------------------------------------------------------

/** The columns an administrator may change (see the grants in the security migration). */
export type BusinessSettingsPatch = Partial<
  Pick<
    BusinessSettings,
    | "business_name"
    | "legal_name"
    | "logo_url"
    | "address"
    | "phone"
    | "email"
    | "facebook_url"
    | "instagram_url"
    | "map_url"
    | "opening_hours"
    | "tin"
    | "receipt_footer"
    | "reservations_enabled"
    | "reservation_notice"
  >
>;

export async function saveBusinessSettings(patch: BusinessSettingsPatch): Promise<BusinessSettings> {
  const row = unwrapRequired(
    await db.from("business_settings").update(patch).eq("id", 1).select("*").maybeSingle(),
    "settings record",
  ) as BusinessSettings;
  const settings = { ...row, opening_hours: Array.isArray(row.opening_hours) ? row.opening_hours : [] };
  queryClient.setQueryData<BusinessSettings>(qk.settings, settings);
  await queryClient.invalidateQueries({ queryKey: qk.settings });
  return settings;
}

// --- Sample data -------------------------------------------------------------

/** How many sample sales, reservations and expenses were added or removed. */
export interface SampleDataCounts {
  sales: number;
  bookings: number;
  expenses: number;
}

function toCounts(value: unknown): SampleDataCounts {
  const raw = (value ?? {}) as Record<string, unknown>;
  const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
  return { sales: n(raw.sales), bookings: n(raw.bookings), expenses: n(raw.expenses) };
}

/**
 * Loads or removes the optional sample dataset (administrators only), then
 * refetches every query: sample rows touch nearly every list and report.
 */
export async function setSampleData(action: "load" | "remove"): Promise<SampleDataCounts> {
  const { data, error } = await db.rpc(action === "load" ? "load_sample_data" : "clear_sample_data");
  if (error) throw error;
  await queryClient.invalidateQueries();
  return toCounts(data);
}

/** Drops blank rows and trims the rest. */
export function cleanOpeningHours(rows: OpeningHours[]): OpeningHours[] {
  return rows
    .map((row) => ({ label: row.label.trim(), hours: row.hours.trim() }))
    .filter((row) => row.label !== "" || row.hours !== "");
}

// --- Ordering ----------------------------------------------------------------

type SortableTable = "gallery_images" | "testimonials";

/**
 * Stores a new order as sort_order 10, 20, 30… and only touches the rows whose
 * position actually changed.
 */
async function saveOrder(
  table: SortableTable,
  orderedIds: string[],
  current: { id: string; sort_order: number }[],
): Promise<void> {
  const existing = new Map(current.map((row) => [row.id, row.sort_order]));
  const changes = orderedIds
    .map((id, index) => ({ id, sort_order: (index + 1) * 10 }))
    .filter((row) => existing.get(row.id) !== row.sort_order);
  const results = await Promise.all(
    changes.map((row) => db.from(table).update({ sort_order: row.sort_order }).eq("id", row.id)),
  );
  const failed = results.find((result) => result.error);
  if (failed?.error) throw failed.error;
}

/** Moves `id` to sit just before or after `neighbourId` in the full ordered list of ids. */
export function moveBeside(ids: string[], id: string, neighbourId: string, where: "before" | "after"): string[] {
  const without = ids.filter((value) => value !== id);
  const index = without.indexOf(neighbourId);
  if (index === -1) return ids;
  without.splice(where === "before" ? index : index + 1, 0, id);
  return without;
}

function nextSortOrder(rows: { sort_order: number }[]): number {
  return rows.reduce((max, row) => Math.max(max, row.sort_order), 0) + 10;
}

// --- Gallery -----------------------------------------------------------------

export interface GalleryImageInput {
  image_url: string;
  caption: string;
  category: GalleryCategory;
  width: number | null;
  height: number | null;
  is_published: boolean;
}

/** Resizes and stores one picture for the gallery; the entry itself is added by addGalleryImages. */
export function uploadGalleryFile(file: File): Promise<UploadedImage> {
  return uploadImage(file, "gallery", 2400);
}

export async function addGalleryImages(inputs: GalleryImageInput[], existing: GalleryImage[]): Promise<void> {
  if (inputs.length === 0) return;
  const start = nextSortOrder(existing);
  const rows = inputs.map((input, index) => ({ ...input, caption: input.caption.trim(), sort_order: start + index * 10 }));
  const { error } = await db.from("gallery_images").insert(rows);
  if (error) throw error;
  await queryClient.invalidateQueries({ queryKey: qk.gallery });
}

export async function updateGalleryImage(
  id: string,
  patch: Partial<Pick<GalleryImage, "caption" | "category" | "is_published">>,
): Promise<void> {
  const { error } = await db.from("gallery_images").update(patch).eq("id", id);
  if (error) throw error;
  await queryClient.invalidateQueries({ queryKey: qk.gallery });
}

/** Removes the gallery entry and, when the picture was uploaded here, the stored file too. */
export async function deleteGalleryImage(image: GalleryImage): Promise<void> {
  const { error } = await db.from("gallery_images").delete().eq("id", image.id);
  if (error) throw error;
  if (!isStockImage(image.image_url)) {
    // The entry is gone either way; a file that could not be removed only wastes storage.
    await removeUploadedImage(image.image_url).catch(() => undefined);
  }
  await queryClient.invalidateQueries({ queryKey: qk.gallery });
}

export async function reorderGallery(orderedIds: string[], current: GalleryImage[]): Promise<void> {
  await saveOrder("gallery_images", orderedIds, current);
  await queryClient.invalidateQueries({ queryKey: qk.gallery });
}

// --- Testimonials ------------------------------------------------------------

export interface TestimonialInput {
  author_name: string;
  author_detail: string;
  quote: string;
  is_published: boolean;
}

function testimonialRow(input: TestimonialInput) {
  return {
    author_name: input.author_name.trim(),
    author_detail: input.author_detail.trim(),
    quote: input.quote.trim(),
    is_published: input.is_published,
  };
}

export async function createTestimonial(input: TestimonialInput, existing: Testimonial[]): Promise<void> {
  const { error } = await db
    .from("testimonials")
    .insert({ ...testimonialRow(input), sort_order: nextSortOrder(existing) });
  if (error) throw error;
  await queryClient.invalidateQueries({ queryKey: qk.testimonials });
}

export async function updateTestimonial(id: string, input: Partial<TestimonialInput>): Promise<void> {
  const patch: Record<string, unknown> = {};
  if (input.author_name !== undefined) patch.author_name = input.author_name.trim();
  if (input.author_detail !== undefined) patch.author_detail = input.author_detail.trim();
  if (input.quote !== undefined) patch.quote = input.quote.trim();
  if (input.is_published !== undefined) patch.is_published = input.is_published;
  const { error } = await db.from("testimonials").update(patch).eq("id", id);
  if (error) throw error;
  await queryClient.invalidateQueries({ queryKey: qk.testimonials });
}

export async function deleteTestimonial(id: string): Promise<void> {
  const { error } = await db.from("testimonials").delete().eq("id", id);
  if (error) throw error;
  await queryClient.invalidateQueries({ queryKey: qk.testimonials });
}

export async function reorderTestimonials(orderedIds: string[], current: Testimonial[]): Promise<void> {
  await saveOrder("testimonials", orderedIds, current);
  await queryClient.invalidateQueries({ queryKey: qk.testimonials });
}

// --- Announcements -----------------------------------------------------------

export interface AnnouncementInput {
  title: string;
  body: string;
  link_url: string;
  link_label: string;
  starts_on: string;
  ends_on: string;
  is_published: boolean;
}

function announcementRow(input: AnnouncementInput) {
  const linkUrl = blankToNull(input.link_url);
  return {
    title: input.title.trim(),
    body: input.body.trim(),
    link_url: linkUrl,
    link_label: linkUrl ? blankToNull(input.link_label) : null,
    starts_on: blankToNull(input.starts_on),
    ends_on: blankToNull(input.ends_on),
    is_published: input.is_published,
  };
}

export async function createAnnouncement(input: AnnouncementInput): Promise<void> {
  const { error } = await db.from("announcements").insert(announcementRow(input));
  if (error) throw error;
  await queryClient.invalidateQueries({ queryKey: qk.announcements });
}

export async function updateAnnouncement(id: string, input: AnnouncementInput): Promise<void> {
  const { error } = await db.from("announcements").update(announcementRow(input)).eq("id", id);
  if (error) throw error;
  await queryClient.invalidateQueries({ queryKey: qk.announcements });
}

export async function setAnnouncementPublished(id: string, isPublished: boolean): Promise<void> {
  const { error } = await db.from("announcements").update({ is_published: isPublished }).eq("id", id);
  if (error) throw error;
  await queryClient.invalidateQueries({ queryKey: qk.announcements });
}

export async function deleteAnnouncement(id: string): Promise<void> {
  const { error } = await db.from("announcements").delete().eq("id", id);
  if (error) throw error;
  await queryClient.invalidateQueries({ queryKey: qk.announcements });
}

/** Where an announcement stands today (Manila date). */
export type AnnouncementState = "live" | "scheduled" | "ended" | "unpublished";

export function announcementState(announcement: Announcement, today: string): AnnouncementState {
  if (!announcement.is_published) return "unpublished";
  if (announcement.ends_on && announcement.ends_on < today) return "ended";
  if (announcement.starts_on && announcement.starts_on > today) return "scheduled";
  return "live";
}
