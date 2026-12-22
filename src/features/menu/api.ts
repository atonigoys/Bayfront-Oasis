import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { z } from "zod";
import type { MenuCategory } from "@/features/content/api";
import type { DateRange } from "@/lib/dates";
import { unwrap, unwrapRequired } from "@/lib/errors";
import { parseAmount } from "@/lib/money";
import { qk, queryClient } from "@/lib/query";
import { db } from "@/lib/db";
import type { MenuCategoryRow, Product, ProductCategory, TopProductRow } from "@/types/domain";

/** The cache entry behind `useMenu()` (every category and item, as staff see them). */
export const menuQueryKey = [...qk.menu, { publicOnly: false }] as const;

/** Refreshes every view of the menu, including the public website's, and the reports that name menu items. */
export function invalidateMenu(): Promise<void[]> {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: qk.menu }),
    queryClient.invalidateQueries({ queryKey: qk.reports }),
  ]);
}

// --- Categories ---------------------------------------------------------------

export const categorySchema = z.object({
  name: z.string().trim().min(1, "Enter a name for the category.").max(120, "Keep the name under 120 characters."),
  kind: z.enum(["food", "beverage", "other"]),
  description: z.string().trim().max(300, "Keep the description under 300 characters."),
  is_active: z.boolean(),
});

export type CategoryInput = z.infer<typeof categorySchema>;

export async function createCategory(input: CategoryInput, sortOrder: number): Promise<ProductCategory> {
  return unwrapRequired(
    await db.from("product_categories").insert({ ...input, sort_order: sortOrder }).select("*").single(),
    "category",
  ) as ProductCategory;
}

export async function updateCategory(id: string, input: Partial<CategoryInput>): Promise<ProductCategory> {
  return unwrapRequired(
    await db.from("product_categories").update(input).eq("id", id).select("*").single(),
    "category",
  ) as ProductCategory;
}

export async function deleteCategory(id: string): Promise<void> {
  const { error } = await db.from("product_categories").delete().eq("id", id);
  if (error) throw error;
}

// --- Items ----------------------------------------------------------------------

export const productSchema = z.object({
  category_id: z.string().min(1, "Choose a category."),
  name: z.string().trim().min(1, "Enter the item's name.").max(160, "Keep the name under 160 characters."),
  description: z.string().trim().max(600, "Keep the description under 600 characters."),
  price: z
    .string()
    .refine((v) => v.trim() !== "", "Enter a price.")
    .refine((v) => {
      const n = parseAmount(v);
      return n !== null && n >= 0;
    }, "Enter a price of zero or more, such as 250 or 1,250.50.")
    .refine((v) => (parseAmount(v) ?? 0) <= 9_999_999_999.99, "That price is too large."),
  is_available: z.boolean(),
  is_published: z.boolean(),
});

export type ProductFormValues = z.infer<typeof productSchema>;

export interface ProductRowInput {
  category_id: string;
  name: string;
  description: string;
  price: number;
  image_url: string | null;
  is_available: boolean;
  is_published: boolean;
}

export async function createProduct(input: ProductRowInput, sortOrder: number): Promise<Product> {
  return unwrapRequired(
    await db.from("products").insert({ ...input, sort_order: sortOrder }).select("*").single(),
    "menu item",
  ) as Product;
}

export async function updateProduct(id: string, patch: Partial<ProductRowInput> & { sort_order?: number }): Promise<Product> {
  return unwrapRequired(
    await db.from("products").update(patch).eq("id", id).select("*").single(),
    "menu item",
  ) as Product;
}

export async function deleteProduct(id: string): Promise<void> {
  const { error } = await db.from("products").delete().eq("id", id);
  if (error) throw error;
}

/** How many lines on past sales name this item. */
export async function countProductSaleLines(productId: string): Promise<number> {
  const { count, error } = await db
    .from("sale_items")
    .select("id", { count: "exact", head: true })
    .eq("product_id", productId);
  if (error) throw error;
  return count ?? 0;
}

/** Applies a change to one item inside the cached menu. Used for instant switches. */
export function patchCachedProduct(menu: MenuCategory[] | undefined, id: string, patch: Partial<Product>) {
  return menu?.map((category) => ({
    ...category,
    products: category.products.map((product) => (product.id === id ? { ...product, ...patch } : product)),
  }));
}

// --- Sales by item and by category (administrators only) ------------------------

/** Every item sold in the period, highest revenue first. The database caps the list at 200 items. */
export const TOP_PRODUCTS_LIMIT = 200;

export async function fetchTopProducts(range: DateRange): Promise<TopProductRow[]> {
  const rows = unwrap(
    await db.rpc("report_top_products", { p_from: range.from, p_to: range.to, p_limit: TOP_PRODUCTS_LIMIT }),
  ) as TopProductRow[] | null;
  return (rows ?? []).map((row) => ({
    ...row,
    quantity: Number(row.quantity),
    revenue: Number(row.revenue),
    sale_count: Number(row.sale_count),
  }));
}

export async function fetchMenuCategorySales(range: DateRange): Promise<MenuCategoryRow[]> {
  const rows = unwrap(
    await db.rpc("report_menu_categories", { p_from: range.from, p_to: range.to }),
  ) as MenuCategoryRow[] | null;
  return (rows ?? []).map((row) => ({ ...row, quantity: Number(row.quantity), revenue: Number(row.revenue) }));
}

export function useTopProducts(range: DateRange, enabled: boolean) {
  return useQuery({
    queryKey: [...qk.reports, "top-products", range.from, range.to],
    queryFn: () => fetchTopProducts(range),
    enabled,
    placeholderData: keepPreviousData,
  });
}

export function useMenuCategorySales(range: DateRange, enabled: boolean) {
  return useQuery({
    queryKey: [...qk.reports, "menu-categories", range.from, range.to],
    queryFn: () => fetchMenuCategorySales(range),
    enabled,
    placeholderData: keepPreviousData,
  });
}
