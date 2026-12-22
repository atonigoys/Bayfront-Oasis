import { z } from "zod";
import { parseOptionalCount } from "@/features/menu/forms";
import { unwrapRequired } from "@/lib/errors";
import { parseAmount } from "@/lib/money";
import { qk, queryClient } from "@/lib/query";
import { db } from "@/lib/db";
import type { EventPackage, EventType, PriceBasis } from "@/types/domain";

/** The cache entries behind `useEventTypes()` and `useEventPackages()` as staff see them. */
export const eventTypesQueryKey = [...qk.eventTypes, { publishedOnly: false }] as const;
export const packagesQueryKey = [...qk.packages, { activeOnly: false }] as const;

/** Refreshes event types and packages everywhere they are shown, including the public website and reservations. */
export function invalidatePackages(): Promise<void[]> {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: qk.eventTypes }),
    queryClient.invalidateQueries({ queryKey: qk.packages }),
    queryClient.invalidateQueries({ queryKey: qk.bookings }),
  ]);
}

const countText = z
  .string()
  .refine((v) => parseOptionalCount(v) !== undefined, "Enter a whole number of guests, or leave it blank.");

function minNotAboveMax(data: { min_guests: string; max_guests: string }): boolean {
  const min = parseOptionalCount(data.min_guests);
  const max = parseOptionalCount(data.max_guests);
  return !(typeof min === "number" && typeof max === "number" && min > max);
}

// --- Event types ---------------------------------------------------------------

export const eventTypeSchema = z
  .object({
    name: z.string().trim().min(1, "Enter a name.").max(120, "Keep the name under 120 characters."),
    slug: z
      .string()
      .trim()
      .min(1, "Enter a web address.")
      .max(80, "Keep the web address under 80 characters.")
      .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "Use lowercase letters, numbers and hyphens, such as garden-weddings."),
    summary: z.string().trim().max(240, "Keep the summary under 240 characters."),
    description: z.string().trim().max(4000, "Keep the description under 4,000 characters."),
    min_guests: countText,
    max_guests: countText,
    is_published: z.boolean(),
  })
  .refine(minNotAboveMax, { path: ["max_guests"], message: "The maximum cannot be less than the minimum." });

export type EventTypeFormValues = z.infer<typeof eventTypeSchema>;

export interface EventTypeRowInput {
  name: string;
  slug: string;
  summary: string;
  description: string;
  image_url: string | null;
  min_guests: number | null;
  max_guests: number | null;
  is_published: boolean;
}

function explainSlugConflict(error: unknown): never {
  if ((error as { code?: string }).code === "23505") {
    throw new Error("Another celebration already uses that web address. Choose a different one.");
  }
  throw error;
}

export async function createEventType(input: EventTypeRowInput, sortOrder: number): Promise<EventType> {
  const result = await db.from("event_types").insert({ ...input, sort_order: sortOrder }).select("*").single();
  if (result.error) explainSlugConflict(result.error);
  return unwrapRequired(result, "event type") as EventType;
}

export async function updateEventType(id: string, patch: Partial<EventTypeRowInput>): Promise<EventType> {
  const result = await db.from("event_types").update(patch).eq("id", id).select("*").single();
  if (result.error) explainSlugConflict(result.error);
  return unwrapRequired(result, "event type") as EventType;
}

export async function deleteEventType(id: string): Promise<void> {
  const { error } = await db.from("event_types").delete().eq("id", id);
  if (error) throw error;
}

// --- Packages --------------------------------------------------------------------

export const MAX_INCLUSIONS = 40;

export const packageSchema = z
  .object({
    event_type_id: z.string().min(1, "Choose the celebration this package belongs to."),
    name: z.string().trim().min(1, "Enter a name for the package.").max(160, "Keep the name under 160 characters."),
    description: z.string().trim().max(2000, "Keep the description under 2,000 characters."),
    pricing: z.enum(["fixed", "on_request"]),
    price: z.string(),
    price_basis: z.enum(["per_event", "per_guest"]),
    min_guests: countText,
    max_guests: countText,
    inclusions: z
      .array(z.string().trim().max(200, "Keep each inclusion under 200 characters."))
      .max(MAX_INCLUSIONS, `A package can list at most ${MAX_INCLUSIONS} inclusions.`),
    is_active: z.boolean(),
  })
  .refine(
    (data) => {
      if (data.pricing === "on_request") return true;
      const n = parseAmount(data.price);
      return data.price.trim() !== "" && n !== null && n >= 0 && n <= 9_999_999_999.99;
    },
    { path: ["price"], message: 'Enter the price, or choose "Price on request".' },
  )
  .refine(minNotAboveMax, { path: ["max_guests"], message: "The maximum cannot be less than the minimum." });

export type PackageFormValues = z.infer<typeof packageSchema>;

export interface PackageRowInput {
  event_type_id: string;
  name: string;
  description: string;
  /** Null is shown to guests as "Price on request". */
  price: number | null;
  price_basis: PriceBasis;
  min_guests: number | null;
  max_guests: number | null;
  inclusions: string[];
  is_active: boolean;
}

/** Turns validated form values into the row to store. */
export function toPackageRow(values: PackageFormValues): PackageRowInput {
  return {
    event_type_id: values.event_type_id,
    name: values.name,
    description: values.description,
    price: values.pricing === "on_request" ? null : (parseAmount(values.price) ?? 0),
    price_basis: values.price_basis,
    min_guests: parseOptionalCount(values.min_guests) ?? null,
    max_guests: parseOptionalCount(values.max_guests) ?? null,
    inclusions: values.inclusions.map((line) => line.trim()).filter((line) => line !== ""),
    is_active: values.is_active,
  };
}

export async function createPackage(input: PackageRowInput, sortOrder: number): Promise<EventPackage> {
  return unwrapRequired(
    await db.from("event_packages").insert({ ...input, sort_order: sortOrder }).select("*").single(),
    "package",
  ) as EventPackage;
}

export async function updatePackage(id: string, patch: Partial<PackageRowInput> & { sort_order?: number }): Promise<EventPackage> {
  return unwrapRequired(
    await db.from("event_packages").update(patch).eq("id", id).select("*").single(),
    "package",
  ) as EventPackage;
}

export async function deletePackage(id: string): Promise<void> {
  const { error } = await db.from("event_packages").delete().eq("id", id);
  if (error) throw error;
}

// --- Where a record is used ---------------------------------------------------------

async function countRows(table: "bookings" | "sale_items", column: string, ids: string[]): Promise<number> {
  if (ids.length === 0) return 0;
  const { count, error } = await db.from(table).select("id", { count: "exact", head: true }).in(column, ids);
  if (error) throw error;
  return count ?? 0;
}

export interface RecordUse {
  /** Reservations that name the record. */
  reservations: number;
  /** Lines on sales transactions that name the record. */
  saleLines: number;
}

/** Reservations and sale lines that name any of these packages. */
export async function countPackageUse(packageIds: string[]): Promise<RecordUse> {
  const [reservations, saleLines] = await Promise.all([
    countRows("bookings", "package_id", packageIds),
    countRows("sale_items", "package_id", packageIds),
  ]);
  return { reservations, saleLines };
}

/** Reservations for an event type, plus everything that names one of its packages. */
export async function countEventTypeUse(eventTypeId: string, packageIds: string[]): Promise<RecordUse> {
  const [direct, viaPackages] = await Promise.all([
    countRows("bookings", "event_type_id", [eventTypeId]),
    countPackageUse(packageIds),
  ]);
  // A reservation usually names both the event type and one of its packages; the larger count covers both.
  return { reservations: Math.max(direct, viaPackages.reservations), saleLines: viaPackages.saleLines };
}
