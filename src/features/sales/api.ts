import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { searchCustomers } from "@/features/customers/api";
import { PAGE_SIZE } from "@/lib/constants";
import type { DateRange } from "@/lib/dates";
import { fromCentavos, toCentavos } from "@/lib/money";
import { qk, queryClient } from "@/lib/query";
import { db } from "@/lib/db";
import { escapeFilter } from "@/lib/utils";
import type { AuditLog, DiscountType, PaymentStatus, Sale, SaleCategory, SaleItem } from "@/types/domain";

// ---------------------------------------------------------------------------
// Shapes
// ---------------------------------------------------------------------------

/** One row of the transaction history. */
export interface SaleListRow extends Sale {
  customer: { id: string; full_name: string; phone: string | null } | null;
}

/** A transaction with everything its detail page and receipt show. */
export interface SaleDetail extends Sale {
  customer: { id: string; full_name: string; phone: string | null; email: string | null; is_sample: boolean } | null;
  booking: { id: string; reference: string; event_date: string } | null;
  items: SaleItem[];
  creator: { full_name: string } | null;
  voider: { full_name: string } | null;
}

/** "open" means still owed: unpaid or partially paid. */
export type SaleStatusFilter = PaymentStatus | "open" | "no_price";

export interface SalesFilters {
  /** Reference, or a customer's name, phone or email. */
  q: string;
  /** Null lists every date. */
  range: DateRange | null;
  category: SaleCategory | null;
  status: SaleStatusFilter | null;
  includeVoided: boolean;
}

export interface SalesTotals {
  /** Transactions counted in the sums (voided ones are left out). */
  count: number;
  /** Voided transactions that match the filters and are listed, but not summed. */
  voidedCount: number;
  total: number;
  collected: number;
  refunded: number;
  balance: number;
  /** True when the filtered set was too large to sum completely. */
  incomplete: boolean;
}

const listSelect = "*, customer:customers!customer_id(id, full_name, phone)";

const detailSelect = [
  "*",
  "customer:customers!customer_id(id, full_name, phone, email, is_sample)",
  "booking:bookings!booking_id(id, reference, event_date)",
  "items:sale_items!sale_id(*)",
  "creator:profiles!created_by(full_name)",
  "voider:profiles!voided_by(full_name)",
].join(", ");

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: string | null | undefined): value is string {
  return typeof value === "string" && uuidPattern.test(value);
}

// ---------------------------------------------------------------------------
// Listing
// ---------------------------------------------------------------------------

/**
 * Turns a search term into a PostgREST `or` filter: the reference contains the
 * term, or the transaction belongs to a customer whose name, phone or email
 * matches. Customers are looked up first because a filter cannot reach across
 * tables. At most 100 matching customers are considered, which keeps the
 * request address within what the API accepts.
 */
async function buildSearchFilter(term: string): Promise<string | null> {
  const cleaned = escapeFilter(term);
  if (!cleaned) return null;
  const customers = await searchCustomers(term, 100);
  const parts = [`reference.ilike.%${cleaned}%`];
  if (customers.length > 0) parts.push(`customer_id.in.(${customers.map((c) => c.id).join(",")})`);
  return parts.join(",");
}

/** The list and its totals ask for the same search, so the lookup is shared for a few seconds. */
function resolveSearchFilter(term: string): Promise<string | null> {
  const trimmed = term.trim();
  if (!trimmed) return Promise.resolve(null);
  return queryClient.fetchQuery({
    queryKey: [...qk.sales, "search-filter", trimmed],
    queryFn: () => buildSearchFilter(trimmed),
    staleTime: 15_000,
  });
}

// The query builder comes from an untyped client; filters are applied structurally.
function applyFilters<Q>(query: Q, filters: SalesFilters, searchFilter: string | null): Q {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let q = query as any;
  if (filters.range) q = q.gte("sale_date", filters.range.from).lte("sale_date", filters.range.to);
  if (filters.category) q = q.eq("category", filters.category);
  if (filters.status === "open") q = q.in("payment_status", ["unpaid", "partial"]);
  // The database calls a sale with no price "paid"; here they are told apart (see saleHasNoPrice).
  else if (filters.status === "no_price") q = q.eq("payment_status", "paid").eq("subtotal", 0);
  else if (filters.status === "paid") q = q.eq("payment_status", "paid").gt("subtotal", 0);
  else if (filters.status) q = q.eq("payment_status", filters.status);
  if (!filters.includeVoided) q = q.is("voided_at", null);
  if (searchFilter) q = q.or(searchFilter);
  return q as Q;
}

export interface SalesPageResult {
  rows: SaleListRow[];
  /** Exact number of transactions matching the filters, across all pages. */
  count: number;
  /** The requested page lies beyond the last one (the list shrank, or the link is stale). */
  outOfRange: boolean;
}

export async function fetchSalesPage(filters: SalesFilters, page: number): Promise<SalesPageResult> {
  const searchFilter = await resolveSearchFilter(filters.q);
  const first = Math.max(0, page) * PAGE_SIZE;
  const query = applyFilters(
    db
      .from("sales")
      .select(listSelect, { count: "exact" })
      .order("sale_date", { ascending: false })
      .order("created_at", { ascending: false })
      .order("id"),
    filters,
    searchFilter,
  ).range(first, first + PAGE_SIZE - 1);

  const { data, error, count } = await query;
  if (error) {
    // PostgREST answers 416 when the offset is past the end of the result.
    if ((error as { code?: string }).code === "PGRST103") return { rows: [], count: 0, outOfRange: true };
    throw error;
  }
  const rows = (data as unknown as SaleListRow[] | null) ?? [];
  return { rows, count: count ?? rows.length, outOfRange: rows.length === 0 && first > 0 };
}

const TOTALS_CHUNK = 1000;
const TOTALS_MAX_CHUNKS = 60;

/**
 * Sums for the whole filtered set, not just the page on screen. The API returns
 * at most 1,000 rows per request, so the figures are read in chunks and added
 * in whole centavos.
 */
export async function fetchSalesTotals(filters: SalesFilters): Promise<SalesTotals> {
  const searchFilter = await resolveSearchFilter(filters.q);
  let count = 0;
  let voidedCount = 0;
  let total = 0;
  let collected = 0;
  let refunded = 0;
  let balance = 0;
  let incomplete = false;

  for (let chunk = 0; ; chunk += 1) {
    if (chunk >= TOTALS_MAX_CHUNKS) {
      incomplete = true;
      break;
    }
    const first = chunk * TOTALS_CHUNK;
    const { data, error } = await applyFilters(
      db.from("sales").select("id, total, amount_paid, amount_refunded, balance_due, voided_at").order("id"),
      filters,
      searchFilter,
    ).range(first, first + TOTALS_CHUNK - 1);
    if (error) {
      if ((error as { code?: string }).code === "PGRST103") break;
      throw error;
    }
    const rows =
      (data as unknown as Pick<Sale, "total" | "amount_paid" | "amount_refunded" | "balance_due" | "voided_at">[] | null) ??
      [];
    for (const row of rows) {
      if (row.voided_at) {
        voidedCount += 1;
        continue;
      }
      count += 1;
      total += toCentavos(row.total);
      collected += toCentavos(row.amount_paid);
      refunded += toCentavos(row.amount_refunded);
      balance += toCentavos(row.balance_due);
    }
    if (rows.length < TOTALS_CHUNK) break;
  }

  return {
    count,
    voidedCount,
    total: fromCentavos(total),
    collected: fromCentavos(collected),
    refunded: fromCentavos(refunded),
    balance: fromCentavos(balance),
    incomplete,
  };
}

function filterKey(filters: SalesFilters) {
  return {
    q: filters.q.trim(),
    from: filters.range?.from ?? null,
    to: filters.range?.to ?? null,
    category: filters.category,
    status: filters.status,
    voided: filters.includeVoided,
  };
}

export function useSalesPage(filters: SalesFilters, page: number) {
  return useQuery({
    queryKey: [...qk.sales, "list", filterKey(filters), page],
    queryFn: () => fetchSalesPage(filters, page),
    placeholderData: keepPreviousData,
  });
}

export function useSalesTotals(filters: SalesFilters) {
  return useQuery({
    queryKey: [...qk.sales, "totals", filterKey(filters)],
    queryFn: () => fetchSalesTotals(filters),
    placeholderData: keepPreviousData,
  });
}

// ---------------------------------------------------------------------------
// One transaction
// ---------------------------------------------------------------------------

/** Returns null when there is no such transaction. */
export async function fetchSale(id: string): Promise<SaleDetail | null> {
  if (!isUuid(id)) return null;
  const { data, error } = await db.from("sales").select(detailSelect).eq("id", id).maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const sale = data as unknown as SaleDetail;
  return { ...sale, items: [...(sale.items ?? [])].sort((a, b) => a.sort_order - b.sort_order) };
}

/**
 * `fresh` always reads the transaction again when the page opens, for the edit
 * form: it must start from what is stored now, not from a cached copy.
 */
export function useSale(id: string | undefined, options: { fresh?: boolean } = {}) {
  return useQuery({
    queryKey: [...qk.sales, "detail", id],
    queryFn: () => fetchSale(id as string),
    enabled: Boolean(id),
    refetchOnMount: options.fresh ? "always" : true,
  });
}

export interface SaleItemInput {
  /** Present for a line that already exists on the transaction, so it is updated in place. */
  id?: string | null;
  product_id?: string | null;
  package_id?: string | null;
  description: string;
  quantity: number;
  unit_price: number;
}

export interface SaveSaleInput {
  /** Null or omitted creates a new transaction. */
  id?: string | null;
  customerId: string | null;
  category: SaleCategory;
  saleDate: string;
  discountType: DiscountType;
  discountValue: number;
  notes: string;
  items: SaleItemInput[];
}

/**
 * Creates or updates a transaction and its lines in one atomic call. The
 * database assigns the reference and works out the subtotal, discount, total,
 * payment status and balance.
 */
export async function saveSale(input: SaveSaleInput): Promise<string> {
  const { data, error } = await db.rpc("save_sale", {
    p_sale_id: input.id ?? null,
    p_customer_id: input.customerId,
    p_category: input.category,
    p_sale_date: input.saleDate,
    p_discount_type: input.discountType,
    p_discount_value: input.discountType === "none" ? 0 : input.discountValue,
    p_notes: input.notes.trim() || null,
    p_items: input.items.map((item) => ({
      id: item.id ?? null,
      product_id: item.product_id ?? null,
      package_id: item.package_id ?? null,
      description: item.description.trim(),
      quantity: item.quantity,
      unit_price: item.unit_price,
    })),
  });
  if (error) throw error;
  return data as string;
}

/** Voids a transaction that holds no payments. Administrators only. */
export async function voidSale(id: string, reason: string): Promise<void> {
  const { error } = await db.rpc("void_sale", { p_sale_id: id, p_reason: reason });
  if (error) throw error;
}

// ---------------------------------------------------------------------------
// Change history (administrators)
// ---------------------------------------------------------------------------

const auditTables = ["sales", "sale_items", "payments"];

/**
 * Audit entries for a transaction, its lines and its payments, newest first.
 * Lines and payments are matched by the sale they belong to, so entries for
 * lines that were later removed are included too.
 */
export async function fetchSaleHistory(saleId: string, relatedIds: string[]): Promise<AuditLog[]> {
  const ids = [saleId, ...relatedIds.filter(isUuid)];
  const base = () =>
    db
      .from("audit_logs")
      .select("*")
      .in("table_name", auditTables)
      .order("occurred_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(200);

  const full = await base().or(
    `record_id.in.(${ids.join(",")}),new_data->>sale_id.eq.${saleId},old_data->>sale_id.eq.${saleId}`,
  );
  if (!full.error) return (full.data as AuditLog[] | null) ?? [];

  // Fall back to the entries that can be found by record id alone.
  const byId = await base().in("record_id", ids);
  if (byId.error) throw byId.error;
  return (byId.data as AuditLog[] | null) ?? [];
}

/**
 * `version` should change whenever the transaction, its lines or its payments
 * change (e.g. the sale's updated_at plus a signature of its payments), so the
 * history is read again after an edit, payment, refund or void.
 */
export function useSaleHistory(saleId: string | undefined, relatedIds: string[], version: string, enabled: boolean) {
  return useQuery({
    queryKey: [...qk.audit, "sale", saleId, version],
    queryFn: () => fetchSaleHistory(saleId as string, relatedIds),
    enabled: enabled && Boolean(saleId),
  });
}
