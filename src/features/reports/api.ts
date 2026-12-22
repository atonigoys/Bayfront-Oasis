import { keepPreviousData, useIsFetching, useQuery, useQueryClient } from "@tanstack/react-query";
import * as React from "react";
import type { Bucket, DateRange } from "@/lib/dates";
import { qk } from "@/lib/query";
import { db } from "@/lib/db";
import type {
  BookingStatus,
  CustomerPerformanceRow,
  DashboardOverview,
  ExpenseCategory,
  ExpenseCategoryRow,
  FinancialSummary,
  MenuCategoryRow,
  PaymentKind,
  PaymentMethod,
  PaymentMethodRow,
  PaymentStatus,
  PeriodComparison,
  ReservationType,
  RevenuePoint,
  SaleCategory,
  TopProductRow,
} from "@/types/domain";

/**
 * Every figure on the overview, analytics, financial and report pages is read
 * here, from the reporting functions in backend/src/35_reports.js
 * or from the recorded rows themselves. Nothing is computed from sample
 * constants; with no records the functions return zeros.
 */

const num = (value: unknown): number => {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
};
const text = (value: unknown): string | null => (typeof value === "string" && value !== "" ? value : null);
const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" ? (value as Record<string, unknown>) : {};

function toSummary(raw: unknown): FinancialSummary {
  const r = record(raw);
  return {
    gross_revenue: num(r.gross_revenue),
    restaurant_revenue: num(r.restaurant_revenue),
    event_revenue: num(r.event_revenue),
    other_revenue: num(r.other_revenue),
    discounts: num(r.discounts),
    transactions: num(r.transactions),
    open_transactions: num(r.open_transactions),
    outstanding: num(r.outstanding),
    collected: num(r.collected),
    refunds: num(r.refunds),
    payment_count: num(r.payment_count),
    expenses: num(r.expenses),
    expense_count: num(r.expense_count),
    net_profit: num(r.net_profit),
  };
}

function toComparison(raw: unknown): PeriodComparison {
  const r = record(raw);
  return {
    from: text(r.from),
    to: text(r.to),
    previous_from: text(r.previous_from),
    previous_to: text(r.previous_to),
    current: toSummary(r.current),
    previous: r.previous ? toSummary(r.previous) : null,
  };
}

// ---------------------------------------------------------------------------
// Reporting functions (administrators only; the database enforces it)
// ---------------------------------------------------------------------------

export async function fetchDashboardOverview(): Promise<DashboardOverview> {
  const { data, error } = await db.rpc("dashboard_overview");
  if (error) throw error;
  const r = record(data);
  const bookings = record(r.bookings);
  const receivables = record(r.receivables);
  const deposits = record(r.deposits_held);
  const counts = record(r.record_counts);
  return {
    as_of: text(r.as_of) ?? "",
    generated_at: text(r.generated_at) ?? "",
    today: toComparison(r.today),
    week: toComparison(r.week),
    month: toComparison(r.month),
    year: toComparison(r.year),
    all_time: { current: toSummary(record(r.all_time).current) },
    bookings: {
      confirmed_upcoming: num(bookings.confirmed_upcoming),
      pending: num(bookings.pending),
      pending_overdue: num(bookings.pending_overdue),
      today: num(bookings.today),
    },
    receivables: { total: num(receivables.total), count: num(receivables.count) },
    deposits_held: { total: num(deposits.total), count: num(deposits.count) },
    record_counts: {
      sales: num(counts.sales),
      payments: num(counts.payments),
      expenses: num(counts.expenses),
      bookings: num(counts.bookings),
      first_sale_date: text(counts.first_sale_date),
    },
  };
}

export async function fetchReportSummary(range: DateRange, previous: DateRange | null): Promise<PeriodComparison> {
  const { data, error } = await db.rpc("report_summary", {
    p_from: range.from,
    p_to: range.to,
    p_prev_from: previous?.from ?? null,
    p_prev_to: previous?.to ?? null,
  });
  if (error) throw error;
  return toComparison(data);
}

export async function fetchRevenueSeries(
  range: DateRange,
  bucket: Bucket,
  category: SaleCategory | null,
): Promise<RevenuePoint[]> {
  const { data, error } = await db.rpc("report_revenue_series", {
    p_from: range.from,
    p_to: range.to,
    p_bucket: bucket,
    p_category: category,
  });
  if (error) throw error;
  return ((data as unknown[] | null) ?? []).map((raw) => {
    const r = record(raw);
    return {
      bucket: String(r.bucket ?? "").slice(0, 10),
      revenue: num(r.revenue),
      restaurant: num(r.restaurant),
      event: num(r.event),
      other: num(r.other),
      transactions: num(r.transactions),
      collected: num(r.collected),
      refunds: num(r.refunds),
      expenses: num(r.expenses),
    };
  });
}

export async function fetchPaymentMethods(range: DateRange): Promise<PaymentMethodRow[]> {
  const { data, error } = await db.rpc("report_payment_methods", { p_from: range.from, p_to: range.to });
  if (error) throw error;
  return ((data as unknown[] | null) ?? []).map((raw) => {
    const r = record(raw);
    return {
      method: r.method as PaymentMethod,
      collected: num(r.collected),
      refunds: num(r.refunds),
      payment_count: num(r.payment_count),
    };
  });
}

export async function fetchTopProducts(range: DateRange, limit: number): Promise<TopProductRow[]> {
  const { data, error } = await db.rpc("report_top_products", {
    p_from: range.from,
    p_to: range.to,
    p_limit: limit,
  });
  if (error) throw error;
  return ((data as unknown[] | null) ?? []).map((raw) => {
    const r = record(raw);
    return {
      product_id: text(r.product_id),
      name: String(r.name ?? ""),
      category_name: text(r.category_name),
      quantity: num(r.quantity),
      revenue: num(r.revenue),
      sale_count: num(r.sale_count),
    };
  });
}

export async function fetchMenuCategories(range: DateRange): Promise<MenuCategoryRow[]> {
  const { data, error } = await db.rpc("report_menu_categories", { p_from: range.from, p_to: range.to });
  if (error) throw error;
  return ((data as unknown[] | null) ?? []).map((raw) => {
    const r = record(raw);
    return {
      category_id: text(r.category_id),
      category_name: String(r.category_name ?? ""),
      kind: (text(r.kind) as MenuCategoryRow["kind"]) ?? null,
      quantity: num(r.quantity),
      revenue: num(r.revenue),
    };
  });
}

export async function fetchExpenseCategories(range: DateRange): Promise<ExpenseCategoryRow[]> {
  const { data, error } = await db.rpc("report_expense_categories", { p_from: range.from, p_to: range.to });
  if (error) throw error;
  return ((data as unknown[] | null) ?? []).map((raw) => {
    const r = record(raw);
    return { category: r.category as ExpenseCategory, amount: num(r.amount), expense_count: num(r.expense_count) };
  });
}

/** The function returns at most 1,000 customers, ranked by revenue. */
export const CUSTOMER_REPORT_LIMIT = 1000;

export async function fetchCustomerPerformance(range: DateRange, limit = CUSTOMER_REPORT_LIMIT): Promise<CustomerPerformanceRow[]> {
  const { data, error } = await db.rpc("report_customers", { p_from: range.from, p_to: range.to, p_limit: limit });
  if (error) throw error;
  return ((data as unknown[] | null) ?? []).map((raw) => {
    const r = record(raw);
    return {
      customer_id: String(r.customer_id ?? ""),
      full_name: String(r.full_name ?? ""),
      transactions: num(r.transactions),
      revenue: num(r.revenue),
      collected: num(r.collected),
      outstanding: num(r.outstanding),
      bookings: num(r.bookings),
      last_sale_date: text(r.last_sale_date),
    };
  });
}

// ---------------------------------------------------------------------------
// Detail rows, read in pages
// ---------------------------------------------------------------------------

/** The API returns at most 1,000 rows per request, so long lists are read page by page. */
const PAGE_ROWS = 1000;
/** The most rows a detailed table will load. Beyond it the page and its exports say so. */
export const DETAIL_ROW_CAP = 20_000;

export interface DetailRows<T> {
  rows: T[];
  /** How many rows match in the database. */
  total: number;
  /** True when `total` is larger than what was loaded. */
  truncated: boolean;
}

interface PageResult {
  data: unknown;
  error: unknown;
  count?: number | null;
}

async function fetchAllRows<T>(page: (from: number, to: number, withCount: boolean) => PromiseLike<PageResult>): Promise<DetailRows<T>> {
  const rows: T[] = [];
  let total: number | null = null;
  for (let from = 0; from < DETAIL_ROW_CAP; from += PAGE_ROWS) {
    const result = await page(from, from + PAGE_ROWS - 1, from === 0);
    if (result.error) throw result.error;
    const batch = (result.data as T[] | null) ?? [];
    if (from === 0 && typeof result.count === "number") total = result.count;
    rows.push(...batch);
    if (batch.length < PAGE_ROWS) break;
  }
  const known = Math.max(total ?? 0, rows.length);
  return { rows, total: known, truncated: known > rows.length };
}

export interface SaleReportRow {
  id: string;
  reference: string;
  sale_date: string;
  category: SaleCategory;
  subtotal: number;
  discount_amount: number;
  total: number;
  amount_paid: number;
  amount_refunded: number;
  balance_due: number;
  payment_status: PaymentStatus;
  is_sample: boolean;
  customer: { full_name: string } | null;
}

const saleColumns =
  "id, reference, sale_date, category, subtotal, discount_amount, total, amount_paid, amount_refunded, balance_due, payment_status, is_sample, customer:customers(full_name)";

/** Non-voided sales dated in the range, oldest first. */
export function fetchSaleRows(range: DateRange, category: SaleCategory | null): Promise<DetailRows<SaleReportRow>> {
  return fetchAllRows<SaleReportRow>((from, to, withCount) => {
    let query = db
      .from("sales")
      .select(saleColumns, withCount ? { count: "exact" } : undefined)
      .is("voided_at", null)
      .gte("sale_date", range.from)
      .lte("sale_date", range.to);
    if (category) query = query.eq("category", category);
    return query.order("sale_date", { ascending: true }).order("reference", { ascending: true }).range(from, to);
  });
}

/** Every non-voided sale with a balance still due, oldest first, whatever its date. */
export function fetchReceivables(): Promise<DetailRows<SaleReportRow>> {
  return fetchAllRows<SaleReportRow>((from, to, withCount) =>
    db
      .from("sales")
      .select(saleColumns, withCount ? { count: "exact" } : undefined)
      .is("voided_at", null)
      .gt("balance_due", 0)
      .order("sale_date", { ascending: true })
      .order("reference", { ascending: true })
      .range(from, to),
  );
}

export interface ItemReportRow {
  id: string;
  product_id: string | null;
  package_id: string | null;
  description: string;
  quantity: number;
  line_total: number;
  products: { name: string; product_categories: { name: string } | null } | null;
}

/** Line items of the non-voided sales dated in the range, optionally of one business category. */
export function fetchItemRows(range: DateRange, category: SaleCategory | null): Promise<DetailRows<ItemReportRow>> {
  return fetchAllRows<ItemReportRow>((from, to, withCount) => {
    let query = db
      .from("sale_items")
      .select(
        "id, product_id, package_id, description, quantity, line_total, products(name, product_categories(name)), sales!inner(category, sale_date, voided_at)",
        withCount ? { count: "exact" } : undefined,
      )
      .is("sales.voided_at", null)
      .gte("sales.sale_date", range.from)
      .lte("sales.sale_date", range.to);
    if (category) query = query.eq("sales.category", category);
    return query.order("id", { ascending: true }).range(from, to);
  });
}

export function useItemRows(range: DateRange, category: SaleCategory | null, enabled = true) {
  return useQuery({
    queryKey: [...qk.reports, "item-rows", rangeKey(range), category ?? "all"],
    queryFn: () => fetchItemRows(range, category),
    placeholderData: keepPreviousData,
    enabled,
  });
}

export interface PaymentReportRow {
  id: string;
  reference: string;
  kind: PaymentKind;
  method: PaymentMethod;
  amount: number;
  reference_no: string | null;
  paid_at: string;
  payment_date: string;
  sale_id: string | null;
  booking_id: string | null;
  is_sample: boolean;
  sale: { reference: string } | null;
  booking: { reference: string } | null;
}

/** Non-voided payments and refunds received in the range, oldest first. */
export function fetchPaymentRows(range: DateRange): Promise<DetailRows<PaymentReportRow>> {
  return fetchAllRows<PaymentReportRow>((from, to, withCount) =>
    db
      .from("payments")
      .select(
        "id, reference, kind, method, amount, reference_no, paid_at, payment_date, sale_id, booking_id, is_sample, sale:sales(reference), booking:bookings(reference)",
        withCount ? { count: "exact" } : undefined,
      )
      .is("voided_at", null)
      .gte("payment_date", range.from)
      .lte("payment_date", range.to)
      .order("paid_at", { ascending: true })
      .order("reference", { ascending: true })
      .range(from, to),
  );
}

export interface ExpenseReportRow {
  id: string;
  expense_date: string;
  category: ExpenseCategory;
  description: string;
  payee: string | null;
  amount: number;
  payment_method: PaymentMethod;
  reference_no: string | null;
  is_sample: boolean;
}

/** Expenses dated in the range, oldest first. */
export function fetchExpenseRows(range: DateRange): Promise<DetailRows<ExpenseReportRow>> {
  return fetchAllRows<ExpenseReportRow>((from, to, withCount) =>
    db
      .from("expenses")
      .select(
        "id, expense_date, category, description, payee, amount, payment_method, reference_no, is_sample",
        withCount ? { count: "exact" } : undefined,
      )
      .gte("expense_date", range.from)
      .lte("expense_date", range.to)
      .order("expense_date", { ascending: true })
      .order("created_at", { ascending: true })
      .range(from, to),
  );
}

// ---------------------------------------------------------------------------
// Operations lists (every signed-in staff member may read these rows)
// ---------------------------------------------------------------------------

export interface BookingLite {
  id: string;
  reference: string;
  contact_name: string;
  reservation_type: ReservationType;
  event_date: string;
  start_time: string;
  end_time: string | null;
  guest_count: number;
  status: BookingStatus;
  is_sample: boolean;
  created_at: string;
  event_type: { name: string } | null;
}

const bookingColumns =
  "id, reference, contact_name, reservation_type, event_date, start_time, end_time, guest_count, status, is_sample, created_at, event_type:event_types(name)";

/** Pending and confirmed reservations dated from `from` to `to`, in the order they happen. */
export async function fetchActiveBookings(from: string, to: string, limit = 50): Promise<{ rows: BookingLite[]; total: number }> {
  const { data, error, count } = await db
    .from("bookings")
    .select(bookingColumns, { count: "exact" })
    .in("status", ["pending", "confirmed"])
    .gte("event_date", from)
    .lte("event_date", to)
    .order("event_date", { ascending: true })
    .order("start_time", { ascending: true })
    .limit(limit);
  if (error) throw error;
  const rows = (data as unknown as BookingLite[] | null) ?? [];
  return { rows, total: count ?? rows.length };
}

/** Requests still waiting for an answer, the longest-waiting first. */
export async function fetchPendingBookings(limit = 6): Promise<{ rows: BookingLite[]; total: number }> {
  const { data, error, count } = await db
    .from("bookings")
    .select(bookingColumns, { count: "exact" })
    .eq("status", "pending")
    .order("created_at", { ascending: true })
    .limit(limit);
  if (error) throw error;
  const rows = (data as unknown as BookingLite[] | null) ?? [];
  return { rows, total: count ?? rows.length };
}

/** Transactions with a balance still due, oldest first. */
export async function fetchOpenBalances(limit = 6): Promise<{ rows: SaleReportRow[]; total: number }> {
  const { data, error, count } = await db
    .from("sales")
    .select(saleColumns, { count: "exact" })
    .is("voided_at", null)
    .gt("balance_due", 0)
    .order("sale_date", { ascending: true })
    .order("reference", { ascending: true })
    .limit(limit);
  if (error) throw error;
  const rows = (data as unknown as SaleReportRow[] | null) ?? [];
  return { rows, total: count ?? rows.length };
}

// ---------------------------------------------------------------------------
// Hooks. Keys sit under qk.reports, so any financial change elsewhere refreshes them.
// ---------------------------------------------------------------------------

const rangeKey = (range: DateRange | null) => (range ? `${range.from}:${range.to}` : "none");

export function useDashboardOverview(enabled = true) {
  return useQuery({
    queryKey: [...qk.reports, "overview"],
    queryFn: fetchDashboardOverview,
    enabled,
    refetchInterval: 5 * 60_000,
  });
}

export function useReportSummary(range: DateRange, previous: DateRange | null, enabled = true) {
  return useQuery({
    queryKey: [...qk.reports, "summary", rangeKey(range), rangeKey(previous)],
    queryFn: () => fetchReportSummary(range, previous),
    placeholderData: keepPreviousData,
    enabled,
  });
}

export function useRevenueSeries(range: DateRange, bucket: Bucket, category: SaleCategory | null, enabled = true) {
  return useQuery({
    queryKey: [...qk.reports, "series", rangeKey(range), bucket, category ?? "all"],
    queryFn: () => fetchRevenueSeries(range, bucket, category),
    placeholderData: keepPreviousData,
    enabled,
  });
}

export function usePaymentMethods(range: DateRange, enabled = true) {
  return useQuery({
    queryKey: [...qk.reports, "payment-methods", rangeKey(range)],
    queryFn: () => fetchPaymentMethods(range),
    placeholderData: keepPreviousData,
    enabled,
  });
}

export function useTopProducts(range: DateRange, limit = 10, enabled = true) {
  return useQuery({
    queryKey: [...qk.reports, "top-products", rangeKey(range), limit],
    queryFn: () => fetchTopProducts(range, limit),
    placeholderData: keepPreviousData,
    enabled,
  });
}

export function useMenuCategories(range: DateRange, enabled = true) {
  return useQuery({
    queryKey: [...qk.reports, "menu-categories", rangeKey(range)],
    queryFn: () => fetchMenuCategories(range),
    placeholderData: keepPreviousData,
    enabled,
  });
}

export function useExpenseCategories(range: DateRange, enabled = true) {
  return useQuery({
    queryKey: [...qk.reports, "expense-categories", rangeKey(range)],
    queryFn: () => fetchExpenseCategories(range),
    placeholderData: keepPreviousData,
    enabled,
  });
}

export function useCustomerPerformance(range: DateRange, enabled = true) {
  return useQuery({
    queryKey: [...qk.reports, "customers", rangeKey(range)],
    queryFn: () => fetchCustomerPerformance(range),
    placeholderData: keepPreviousData,
    enabled,
  });
}

export function useSaleRows(range: DateRange, category: SaleCategory | null, enabled = true) {
  return useQuery({
    queryKey: [...qk.reports, "sale-rows", rangeKey(range), category ?? "all"],
    queryFn: () => fetchSaleRows(range, category),
    placeholderData: keepPreviousData,
    enabled,
  });
}

export function usePaymentRows(range: DateRange, enabled = true) {
  return useQuery({
    queryKey: [...qk.reports, "payment-rows", rangeKey(range)],
    queryFn: () => fetchPaymentRows(range),
    placeholderData: keepPreviousData,
    enabled,
  });
}

export function useExpenseRows(range: DateRange, enabled = true) {
  return useQuery({
    queryKey: [...qk.reports, "expense-rows", rangeKey(range)],
    queryFn: () => fetchExpenseRows(range),
    placeholderData: keepPreviousData,
    enabled,
  });
}

export function useReceivables(enabled = true) {
  return useQuery({
    queryKey: [...qk.reports, "receivables"],
    queryFn: fetchReceivables,
    enabled,
  });
}

/** Lists on the overview. Keyed under bookings and sales so edits there refresh them. */
export function useActiveBookings(from: string, to: string, limit = 50) {
  return useQuery({
    queryKey: [...qk.bookings, "active", from, to, limit],
    queryFn: () => fetchActiveBookings(from, to, limit),
    refetchInterval: 2 * 60_000,
  });
}

export function usePendingBookings(limit = 6) {
  return useQuery({
    queryKey: [...qk.bookings, "pending-requests", limit],
    queryFn: () => fetchPendingBookings(limit),
    refetchInterval: 2 * 60_000,
  });
}

export function useOpenBalances(limit = 6) {
  return useQuery({
    queryKey: [...qk.sales, "open-balances", limit],
    queryFn: () => fetchOpenBalances(limit),
  });
}

/** Business name and the sample-data flag, for report headings. Re-exported so pages read data only from here. */
export { useBusinessSettings } from "@/features/content/api";

/** Reads every figure on the overview again, and says whether a read is in progress. */
export function useRefreshReports(): { refresh: () => Promise<void>; refreshing: boolean } {
  const queryClient = useQueryClient();
  const busy =
    useIsFetching({ queryKey: qk.reports }) + useIsFetching({ queryKey: qk.bookings }) + useIsFetching({ queryKey: qk.sales });
  const refresh = React.useCallback(async () => {
    await Promise.all([qk.reports, qk.bookings, qk.sales].map((queryKey) => queryClient.invalidateQueries({ queryKey })));
  }, [queryClient]);
  return { refresh, refreshing: busy > 0 };
}

// ---------------------------------------------------------------------------
// Small helpers shared by the pages
// ---------------------------------------------------------------------------

/** Adds amounts in whole centavos, so long columns total exactly. */
export function sumAmounts(values: Iterable<number>): number {
  let centavos = 0;
  for (const value of values) centavos += Math.round((Number(value) || 0) * 100);
  return centavos / 100;
}

export interface SeriesTotals {
  revenue: number;
  restaurant: number;
  event: number;
  other: number;
  transactions: number;
  collected: number;
  refunds: number;
  expenses: number;
}

export function totalSeries(points: RevenuePoint[]): SeriesTotals {
  return {
    revenue: sumAmounts(points.map((p) => p.revenue)),
    restaurant: sumAmounts(points.map((p) => p.restaurant)),
    event: sumAmounts(points.map((p) => p.event)),
    other: sumAmounts(points.map((p) => p.other)),
    transactions: points.reduce((sum, p) => sum + p.transactions, 0),
    collected: sumAmounts(points.map((p) => p.collected)),
    refunds: sumAmounts(points.map((p) => p.refunds)),
    expenses: sumAmounts(points.map((p) => p.expenses)),
  };
}
