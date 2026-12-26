import * as React from "react";
import { RankedBars, TimeSeriesChart, type SeriesDef } from "@/components/charts";
import {
  chartColors,
  expenseCategoryLabels,
  measureColors,
  paymentMethodColors,
  paymentMethodLabels,
  NO_PRICE_LABEL,
  paymentStatusLabels,
  saleHasNoPrice,
  saleCategoryColors,
  saleCategoryLabels,
} from "@/lib/constants";
import { type Bucket, bucketFor, type DateRange, diffInDays, formatDateRange, formatDateTime, previousRange } from "@/lib/dates";
import type { ExportRow, ExportTable } from "@/lib/export";
import { formatPeso } from "@/lib/money";
import { plural } from "@/lib/utils";
import type { RevenuePoint, SaleCategory } from "@/types/domain";
import {
  CUSTOMER_REPORT_LIMIT,
  type DetailRows,
  type SaleReportRow,
  sumAmounts,
  totalSeries,
  useCustomerPerformance,
  useExpenseCategories,
  useExpenseRows,
  useItemRows,
  usePaymentMethods,
  usePaymentRows,
  useReportSummary,
  useRevenueSeries,
  useSaleRows,
} from "./api";
import type { ReportDef } from "./catalog";
import {
  bucketFormatter,
  bucketLabel,
  bucketNoun,
  categoryLegend,
  categoryOrder,
  categoryPlural,
  categoryRevenue,
  categorySeries,
  seriesVariant,
  toSeriesRows,
} from "./chartData";
import { definitions } from "./definitions";
import { type ReportBody, type ReportState, ReportView } from "./ReportView";

interface BodyProps {
  def: ReportDef;
  range: DateRange;
}

/** The reporting function limits daily figures to about two years. */
const MAX_DAILY_SPAN = 800;

const max = (...values: number[]) => Math.max(0, ...values);

/** Loading, error and freshness for a set of queries that together make one report. */
function combine(
  queries: {
    isPending: boolean;
    isError: boolean;
    error: unknown;
    isPlaceholderData: boolean;
    dataUpdatedAt: number;
    refetch: () => unknown;
  }[],
): ReportState {
  return {
    loading: queries.some((q) => q.isPending),
    error: queries.find((q) => q.isError)?.error ?? null,
    onRetry: () => queries.forEach((q) => void q.refetch()),
    stale: queries.some((q) => q.isPlaceholderData),
    updatedAt: max(...queries.map((q) => q.dataUpdatedAt)),
  };
}

function truncationNote(detail: DetailRows<unknown>, noun: string): string | undefined {
  return detail.truncated
    ? `Only the first ${detail.rows.length.toLocaleString("en-PH")} of ${detail.total.toLocaleString("en-PH")} ${noun} are listed. The totals of this table cover the listed rows only; the summary figures above cover the whole period.`
    : undefined;
}

// ---------------------------------------------------------------------------
// Shared tables
// ---------------------------------------------------------------------------

function salesSeriesTable(points: RevenuePoint[], bucket: Bucket): ExportTable {
  const t = totalSeries(points);
  return {
    title: `Sales by ${bucketNoun[bucket].toLowerCase()}`,
    columns: [
      { key: "bucket", header: bucketNoun[bucket], width: bucket === "week" ? 30 : 18 },
      { key: "transactions", header: "Transactions", type: "number" },
      { key: "restaurant", header: "Restaurant", type: "money" },
      { key: "event", header: "Events", type: "money" },
      { key: "other", header: "Other", type: "money" },
      { key: "revenue", header: "Gross revenue", type: "money" },
      { key: "collected", header: "Collected", type: "money" },
      { key: "refunds", header: "Refunds", type: "money" },
    ],
    rows: points.map((p) => ({
      values: {
        bucket: bucketLabel(p.bucket, bucket),
        transactions: p.transactions,
        restaurant: p.restaurant,
        event: p.event,
        other: p.other,
        revenue: p.revenue,
        collected: p.collected,
        refunds: p.refunds,
      },
    })),
    totals: {
      bucket: "Total",
      transactions: t.transactions,
      restaurant: t.restaurant,
      event: t.event,
      other: t.other,
      revenue: t.revenue,
      collected: t.collected,
      refunds: t.refunds,
    },
  };
}

function transactionsTable(detail: DetailRows<SaleReportRow>, title: string): ExportTable {
  const rows = detail.rows;
  return {
    title,
    note: truncationNote(detail, "transactions"),
    columns: [
      { key: "reference", header: "Transaction", width: 18 },
      { key: "date", header: "Date", type: "date" },
      { key: "customer", header: "Customer", width: 24 },
      { key: "category", header: "Category", width: 12 },
      { key: "total", header: "Total", type: "money" },
      { key: "paid", header: "Paid", type: "money" },
      { key: "refunded", header: "Refunded", type: "money" },
      { key: "balance", header: "Balance due", type: "money" },
      { key: "status", header: "Status", width: 14 },
    ],
    rows: rows.map(
      (s): ExportRow => ({
        to: `/admin/sales/${s.id}`,
        values: {
          reference: s.is_sample ? `${s.reference} (sample)` : s.reference,
          date: s.sale_date,
          customer: s.customer?.full_name ?? "Walk-in",
          category: saleCategoryLabels[s.category] ?? s.category,
          total: Number(s.total),
          paid: Number(s.amount_paid),
          refunded: Number(s.amount_refunded),
          balance: Number(s.balance_due),
          status: saleHasNoPrice(s) ? NO_PRICE_LABEL : (paymentStatusLabels[s.payment_status] ?? s.payment_status),
        },
      }),
    ),
    totals: {
      reference: `Total (${rows.length.toLocaleString("en-PH")})`,
      total: sumAmounts(rows.map((s) => s.total)),
      paid: sumAmounts(rows.map((s) => s.amount_paid)),
      refunded: sumAmounts(rows.map((s) => s.amount_refunded)),
      balance: sumAmounts(rows.map((s) => s.balance_due)),
    },
  };
}

// ---------------------------------------------------------------------------
// Daily, weekly, monthly and annual sales
// ---------------------------------------------------------------------------

const periodNotes: Record<Bucket, string | null> = {
  day: null,
  week: "Weeks run Monday to Sunday. The first and last weeks are partial when the period does not start on a Monday or end on a Sunday.",
  month: "The first and last months are partial when the period does not start on the 1st or end on the last day of a month.",
  year: "The first and last years are partial when the period does not cover them in full.",
};

export function SalesSeriesReport({ def, range, bucket, withTransactions }: BodyProps & { bucket: Bucket; withTransactions?: boolean }) {
  const tooLong = bucket === "day" && diffInDays(range.from, range.to) + 1 > MAX_DAILY_SPAN;
  const series = useRevenueSeries(range, bucket, null, !tooLong);
  const sales = useSaleRows(range, null, Boolean(withTransactions) && !tooLong);

  const queries = withTransactions ? [series, sales] : [series];
  const state: ReportState = tooLong
    ? {
        loading: false,
        error: new Error(
          "Daily figures cover up to about two years (800 days). Choose a shorter period, or use the weekly or monthly sales report.",
        ),
        onRetry: () => undefined,
        stale: false,
        updatedAt: 0,
      }
    : combine(queries);

  const body = React.useMemo<ReportBody | null>(() => {
    if (tooLong || !series.data || (withTransactions && !sales.data)) return null;
    const points = series.data;
    const t = totalSeries(points);
    const many = points.length > 40;
    const tables = [salesSeriesTable(points, bucket)];
    if (withTransactions && sales.data) tables.push(transactionsTable(sales.data, "Transactions"));
    return {
      summary: [
        { label: "Gross revenue", value: t.revenue, type: "money" },
        { label: "Transactions", value: t.transactions, type: "number" },
        { label: "Average per transaction", value: t.transactions > 0 ? t.revenue / t.transactions : null, type: "money" },
        { label: "Restaurant revenue", value: t.restaurant, type: "money" },
        { label: "Event revenue", value: t.event, type: "money" },
        { label: "Collected", value: t.collected, type: "money" },
      ],
      notes: [definitions.grossRevenue, definitions.collected, ...(periodNotes[bucket] ? [periodNotes[bucket] as string] : [])],
      tables,
      chart: {
        title: `Gross revenue by ${bucketNoun[bucket].toLowerCase()}`,
        description: "Split by business category.",
        summary: `Gross revenue by ${bucketNoun[bucket].toLowerCase()}, ${formatPeso(t.revenue)} in total: restaurant ${formatPeso(t.restaurant)}, events ${formatPeso(t.event)}, other ${formatPeso(t.other)}.`,
        legend: many ? categorySeries.map((s) => ({ label: s.label, color: s.color, mark: "line" as const })) : categoryLegend,
        element: (
          <TimeSeriesChart
            data={toSeriesRows(points)}
            series={categorySeries}
            variant={many ? "line" : "stacked"}
            formatX={bucketFormatter(bucket)}
            totalLabel="Gross revenue"
          />
        ),
        tableIndex: 0,
        empty: t.revenue === 0,
        emptyTitle: "No sales in this period",
      },
    };
  }, [tooLong, series.data, sales.data, withTransactions, bucket]);

  return <ReportView def={def} range={range} state={state} body={body} />;
}

// ---------------------------------------------------------------------------
// Event revenue and restaurant sales
// ---------------------------------------------------------------------------

export function CategoryReport({ def, range, category }: BodyProps & { category: SaleCategory }) {
  const bucket = bucketFor(range);
  const series = useRevenueSeries(range, bucket, category);
  const sales = useSaleRows(range, category);
  const withItems = category === "restaurant";
  const items = useItemRows(range, category, withItems);
  const state = combine(withItems ? [series, sales, items] : [series, sales]);
  const name = categoryPlural[category];

  const body = React.useMemo<ReportBody | null>(() => {
    if (!series.data || !sales.data || (withItems && !items.data)) return null;
    const points = series.data;
    const t = totalSeries(points);
    const rows = sales.data.rows;
    const discounts = sumAmounts(rows.map((s) => s.discount_amount));
    const outstanding = sumAmounts(rows.map((s) => s.balance_due));
    const tables: ExportTable[] = [];

    if (withItems && items.data) {
      const grouped = new Map<string, { name: string; category: string; quantity: number; sales: number }>();
      for (const item of items.data.rows) {
        const key = item.product_id ?? `custom:${item.description}`;
        const entry = grouped.get(key) ?? {
          name: item.products?.name ?? item.description,
          category: item.products?.product_categories?.name ?? (item.package_id ? "Event packages" : "Not on the menu"),
          quantity: 0,
          sales: 0,
        };
        entry.quantity = Math.round((entry.quantity + Number(item.quantity)) * 100) / 100;
        entry.sales = sumAmounts([entry.sales, Number(item.line_total)]);
        grouped.set(key, entry);
      }
      const list = [...grouped.values()].sort((a, b) => b.sales - a.sales || a.name.localeCompare(b.name));
      tables.push({
        title: "Items sold",
        note:
          truncationNote(items.data, "item lines") ??
          "Line totals before any discount on the whole transaction. Items that are not on the menu were typed in on the transaction.",
        columns: [
          { key: "name", header: "Item", width: 30 },
          { key: "category", header: "Menu category", width: 22 },
          { key: "quantity", header: "Quantity", type: "number" },
          { key: "sales", header: "Sales", type: "money" },
        ],
        rows: list.map((e) => ({ values: { name: e.name, category: e.category, quantity: e.quantity, sales: e.sales } })),
        totals: {
          name: "Total",
          quantity: Math.round(list.reduce((sum, e) => sum + e.quantity, 0) * 100) / 100,
          sales: sumAmounts(list.map((e) => e.sales)),
        },
      });
    }
    tables.push(transactionsTable(sales.data, `${name} transactions`));
    tables.push({ ...salesSeriesTable(points, bucket), title: `${name} sales by ${bucketNoun[bucket].toLowerCase()}` });
    const seriesIndex = tables.length - 1;

    const color = saleCategoryColors[category];
    const series1: SeriesDef[] = [{ key: "revenue", label: `${name} revenue`, color }];

    return {
      summary: [
        { label: `${name} revenue`, value: t.revenue, type: "money" },
        { label: "Transactions", value: t.transactions, type: "number" },
        { label: "Average per transaction", value: t.transactions > 0 ? t.revenue / t.transactions : null, type: "money" },
        { label: "Discounts given", value: discounts, type: "money" },
        { label: "Collected on these sales", value: t.collected, type: "money" },
        { label: "Still owed on these sales", value: outstanding, type: "money" },
      ],
      notes: [
        `${name} revenue is the total of ${name.toLowerCase()} transactions dated in the period, after discounts. Voided transactions are left out.`,
        `Collected counts payments received in the period on ${name.toLowerCase()} transactions.${category === "event" ? " Deposits on reservations that have not been converted into a transaction are not included; see the payment collection report." : ""}`,
        "Still owed is the unpaid balance on the transactions listed.",
      ],
      tables,
      chart: {
        title: `${name} revenue by ${bucketNoun[bucket].toLowerCase()}`,
        description: formatDateRange(range.from, range.to),
        summary: `${name} revenue by ${bucketNoun[bucket].toLowerCase()}, ${formatPeso(t.revenue)} in total from ${t.transactions} transactions.`,
        element: (
          <TimeSeriesChart
            data={toSeriesRows(points)}
            series={series1}
            variant={seriesVariant(points.length)}
            formatX={bucketFormatter(bucket)}
          />
        ),
        tableIndex: seriesIndex,
        empty: t.revenue === 0,
        emptyTitle: `No ${name.toLowerCase()} sales in this period`,
      },
    };
  }, [series.data, sales.data, items.data, withItems, bucket, name, category, range.from, range.to]);

  return <ReportView def={def} range={range} state={state} body={body} />;
}

// ---------------------------------------------------------------------------
// Expenses
// ---------------------------------------------------------------------------

export function ExpenseReport({ def, range }: BodyProps) {
  const rows = useExpenseRows(range);
  const categories = useExpenseCategories(range);
  const state = combine([rows, categories]);

  const body = React.useMemo<ReportBody | null>(() => {
    if (!rows.data || !categories.data) return null;
    const total = sumAmounts(categories.data.map((c) => c.amount));
    const count = categories.data.reduce((sum, c) => sum + c.expense_count, 0);
    const ranked = [...categories.data].sort((a, b) => b.amount - a.amount);
    const largest = ranked[0] && ranked[0].amount > 0 ? ranked[0] : null;
    const list = rows.data.rows;

    return {
      summary: [
        { label: "Total expenses", value: total, type: "money" },
        { label: "Entries", value: count, type: "number" },
        { label: "Average per entry", value: count > 0 ? total / count : null, type: "money" },
        { label: "Largest category", value: largest ? expenseCategoryLabels[largest.category] : null },
        { label: "Largest category amount", value: largest ? largest.amount : null, type: "money" },
      ],
      notes: [definitions.expenses],
      tables: [
        {
          title: "Expenses by category",
          columns: [
            { key: "category", header: "Category", width: 28 },
            { key: "count", header: "Entries", type: "number" },
            { key: "amount", header: "Amount", type: "money" },
            { key: "share", header: "Share", type: "percent" },
          ],
          rows: categories.data.map((c) => ({
            values: {
              category: expenseCategoryLabels[c.category] ?? c.category,
              count: c.expense_count,
              amount: c.amount,
              share: total > 0 ? c.amount / total : null,
            },
          })),
          totals: { category: "Total", count, amount: total, share: total > 0 ? 1 : null },
        },
        {
          title: "Expense entries",
          note: truncationNote(rows.data, "entries"),
          columns: [
            { key: "date", header: "Date", type: "date" },
            { key: "category", header: "Category", width: 22 },
            { key: "description", header: "Description", width: 34 },
            { key: "payee", header: "Paid to", width: 20 },
            { key: "method", header: "Method", width: 14 },
            { key: "reference", header: "Reference", width: 16 },
            { key: "amount", header: "Amount", type: "money" },
          ],
          rows: list.map((e) => ({
            values: {
              date: e.expense_date,
              category: expenseCategoryLabels[e.category] ?? e.category,
              description: e.is_sample ? `${e.description} (sample)` : e.description,
              payee: e.payee,
              method: paymentMethodLabels[e.payment_method] ?? e.payment_method,
              reference: e.reference_no,
              amount: Number(e.amount),
            },
          })),
          totals: { date: `Total (${list.length.toLocaleString("en-PH")})`, amount: sumAmounts(list.map((e) => e.amount)) },
        },
      ],
      chart: {
        title: "Expenses by category",
        summary: `Expenses by category, ${formatPeso(total)} in total.`,
        asImage: false,
        element: (
          <RankedBars
            items={ranked
              .filter((c) => c.amount > 0)
              .map((c) => ({
                key: c.category,
                label: expenseCategoryLabels[c.category] ?? c.category,
                value: c.amount,
                detail: `${plural(c.expense_count, "entry", "entries")}`,
              }))}
            color={measureColors.expenses}
            showShare
            valueNoun="spent"
          />
        ),
        tableIndex: 0,
        empty: total === 0,
        emptyTitle: "No expenses recorded in this period",
      },
    };
  }, [rows.data, categories.data]);

  return <ReportView def={def} range={range} state={state} body={body} />;
}

// ---------------------------------------------------------------------------
// Profit and loss
// ---------------------------------------------------------------------------

export function ProfitAndLossReport({ def, range }: BodyProps) {
  const previous = React.useMemo(() => previousRange(range), [range]);
  const bucket = bucketFor(range);
  const summary = useReportSummary(range, previous);
  const expensesNow = useExpenseCategories(range);
  const expensesBefore = useExpenseCategories(previous);
  const series = useRevenueSeries(range, bucket, null);
  const state = combine([summary, expensesNow, expensesBefore, series]);

  const body = React.useMemo<ReportBody | null>(() => {
    if (!summary.data || !expensesNow.data || !expensesBefore.data || !series.data) return null;
    const now = summary.data.current;
    const before = summary.data.previous;
    const prevByCategory = new Map(expensesBefore.data.map((e) => [e.category, e.amount]));
    const neg = (n: number) => (n === 0 ? 0 : -n);

    const statement: ExportRow[] = [
      ...categoryOrder.map((c) => ({
        indent: true,
        values: {
          line: `${categoryPlural[c]} revenue`,
          current: categoryRevenue(now, c),
          previous: before ? categoryRevenue(before, c) : null,
        },
      })),
      { bold: true, values: { line: "Gross revenue", current: now.gross_revenue, previous: before?.gross_revenue ?? null } },
      { values: { line: "Less refunds", current: neg(now.refunds), previous: before ? neg(before.refunds) : null } },
      ...expensesNow.data
        .filter((e) => e.amount > 0 || (prevByCategory.get(e.category) ?? 0) > 0)
        .map((e) => ({
          indent: true,
          values: {
            line: expenseCategoryLabels[e.category] ?? e.category,
            current: neg(e.amount),
            previous: before ? neg(prevByCategory.get(e.category) ?? 0) : null,
          },
        })),
      {
        bold: true,
        values: { line: "Less operating expenses", current: neg(now.expenses), previous: before ? neg(before.expenses) : null },
      },
      { bold: true, values: { line: "Estimated net profit", current: now.net_profit, previous: before?.net_profit ?? null } },
    ];

    const points = series.data;
    const t = totalSeries(points);
    const netSeries: SeriesDef[] = [{ key: "net", label: "Estimated net profit", color: chartColors.series[4] }];

    return {
      summary: [
        { label: "Estimated net profit", value: now.net_profit, type: "money" },
        { label: "Gross revenue", value: now.gross_revenue, type: "money" },
        { label: "Refunds", value: now.refunds, type: "money" },
        { label: "Operating expenses", value: now.expenses, type: "money" },
        { label: "Discounts given (already deducted from revenue)", value: now.discounts, type: "money" },
        { label: "Collected (for reference; not part of the profit figure)", value: now.collected, type: "money" },
      ],
      notes: [definitions.netProfit, definitions.grossRevenue, definitions.expenses],
      tables: [
        {
          title: "Statement",
          note: `This period: ${formatDateRange(range.from, range.to)}. Previous period: ${formatDateRange(previous.from, previous.to)}. Deductions are shown as negative amounts.`,
          columns: [
            { key: "line", header: "Line", width: 40 },
            { key: "current", header: "This period", type: "money" },
            { key: "previous", header: "Previous period", type: "money" },
          ],
          rows: statement,
        },
        {
          title: `Estimated net profit by ${bucketNoun[bucket].toLowerCase()}`,
          columns: [
            { key: "bucket", header: bucketNoun[bucket], width: bucket === "week" ? 30 : 18 },
            { key: "revenue", header: "Gross revenue", type: "money" },
            { key: "refunds", header: "Refunds", type: "money" },
            { key: "expenses", header: "Expenses", type: "money" },
            { key: "net", header: "Estimated net profit", type: "money" },
          ],
          rows: points.map((p) => ({
            values: {
              bucket: bucketLabel(p.bucket, bucket),
              revenue: p.revenue,
              refunds: p.refunds,
              expenses: p.expenses,
              net: sumAmounts([p.revenue, -p.refunds, -p.expenses]),
            },
          })),
          totals: {
            bucket: "Total",
            revenue: t.revenue,
            refunds: t.refunds,
            expenses: t.expenses,
            net: sumAmounts([t.revenue, -t.refunds, -t.expenses]),
          },
        },
      ],
      chart: {
        title: `Estimated net profit by ${bucketNoun[bucket].toLowerCase()}`,
        description: "Gross revenue less refunds and expenses in each period. Below the zero line, costs were higher than revenue.",
        summary: `Estimated net profit by ${bucketNoun[bucket].toLowerCase()}, ${formatPeso(sumAmounts([t.revenue, -t.refunds, -t.expenses]))} for the whole period.`,
        element: (
          <TimeSeriesChart data={toSeriesRows(points)} series={netSeries} variant="line" formatX={bucketFormatter(bucket)} zeroLine />
        ),
        tableIndex: 1,
        empty: t.revenue === 0 && t.refunds === 0 && t.expenses === 0,
      },
    };
  }, [summary.data, expensesNow.data, expensesBefore.data, series.data, bucket, range.from, range.to, previous.from, previous.to]);

  return <ReportView def={def} range={range} state={state} body={body} />;
}

// ---------------------------------------------------------------------------
// Customer performance
// ---------------------------------------------------------------------------

export function CustomerReport({ def, range }: BodyProps) {
  const customers = useCustomerPerformance(range);
  const state = combine([customers]);

  const body = React.useMemo<ReportBody | null>(() => {
    if (!customers.data) return null;
    const rows = customers.data;
    const capped = rows.length >= CUSTOMER_REPORT_LIMIT;
    const revenue = sumAmounts(rows.map((r) => r.revenue));
    const collected = sumAmounts(rows.map((r) => r.collected));
    const outstanding = sumAmounts(rows.map((r) => r.outstanding));
    const transactions = rows.reduce((sum, r) => sum + r.transactions, 0);
    const bookings = rows.reduce((sum, r) => sum + r.bookings, 0);
    const top = rows.filter((r) => r.revenue > 0).slice(0, 10);

    return {
      summary: [
        { label: "Revenue from named customers", value: revenue, type: "money" },
        { label: "Customers", value: rows.length, type: "number" },
        { label: "Transactions", value: transactions, type: "number" },
        { label: "Collected", value: collected, type: "money" },
        { label: "Still owed", value: outstanding, type: "money" },
        { label: "Reservations", value: bookings, type: "number" },
      ],
      notes: [
        "Only transactions assigned to a customer are counted; walk-in sales are left out.",
        "Revenue here is net of refunds. Collected is the amount paid on these transactions less refunds, whatever date it was received. Still owed is their unpaid balance.",
        "Reservations counts reservations dated in the period that were not cancelled.",
        ...(capped ? [`Only the ${CUSTOMER_REPORT_LIMIT.toLocaleString("en-PH")} customers with the highest revenue are included.`] : []),
      ],
      tables: [
        {
          title: "Customers",
          columns: [
            { key: "name", header: "Customer", width: 28 },
            { key: "transactions", header: "Transactions", type: "number" },
            { key: "bookings", header: "Reservations", type: "number" },
            { key: "revenue", header: "Revenue", type: "money" },
            { key: "collected", header: "Collected", type: "money" },
            { key: "outstanding", header: "Still owed", type: "money" },
            { key: "last", header: "Last transaction", type: "date" },
          ],
          rows: rows.map((r) => ({
            to: `/admin/customers/${r.customer_id}`,
            values: {
              name: r.full_name,
              transactions: r.transactions,
              bookings: r.bookings,
              revenue: r.revenue,
              collected: r.collected,
              outstanding: r.outstanding,
              last: r.last_sale_date,
            },
          })),
          totals: { name: "Total", transactions, bookings, revenue, collected, outstanding },
        },
      ],
      chart: {
        title: "Top customers by revenue",
        description: "The ten customers with the highest revenue in the period.",
        summary: `The ${top.length} customers with the highest revenue in the period.`,
        asImage: false,
        element: (
          <RankedBars
            items={top.map((r) => ({
              key: r.customer_id,
              label: r.full_name,
              value: r.revenue,
              to: `/admin/customers/${r.customer_id}`,
              detail: `${plural(r.transactions, "transaction")}`,
            }))}
            valueNoun="revenue"
          />
        ),
        empty: top.length === 0,
        emptyTitle: "No customer transactions in this period",
      },
    };
  }, [customers.data]);

  return <ReportView def={def} range={range} state={state} body={body} />;
}

// ---------------------------------------------------------------------------
// Payment collection
// ---------------------------------------------------------------------------

export function PaymentCollectionReport({ def, range }: BodyProps) {
  const rows = usePaymentRows(range);
  const methods = usePaymentMethods(range);
  const state = combine([rows, methods]);

  const body = React.useMemo<ReportBody | null>(() => {
    if (!rows.data || !methods.data) return null;
    const collected = sumAmounts(methods.data.map((m) => m.collected));
    const refunds = sumAmounts(methods.data.map((m) => m.refunds));
    const count = methods.data.reduce((sum, m) => sum + m.payment_count, 0);
    const list = rows.data.rows;
    const deposits = sumAmounts(list.filter((p) => p.kind === "payment" && !p.sale_id).map((p) => p.amount));

    return {
      summary: [
        { label: "Collected", value: collected, type: "money" },
        { label: "Refunds", value: refunds, type: "money" },
        { label: "Net collected", value: sumAmounts([collected, -refunds]), type: "money" },
        { label: "Payments", value: count, type: "number" },
        { label: "Deposits on unconverted reservations", value: deposits, type: "money" },
      ],
      notes: [
        definitions.collected,
        "Voided entries are left out. Deposits on reservations that were later converted into a transaction are listed against that transaction.",
      ],
      tables: [
        {
          title: "By payment method",
          columns: [
            { key: "method", header: "Method", width: 18 },
            { key: "count", header: "Payments", type: "number" },
            { key: "collected", header: "Collected", type: "money" },
            { key: "refunds", header: "Refunds", type: "money" },
            { key: "net", header: "Net", type: "money" },
          ],
          rows: methods.data.map((m) => ({
            values: {
              method: paymentMethodLabels[m.method] ?? m.method,
              count: m.payment_count,
              collected: m.collected,
              refunds: m.refunds,
              net: sumAmounts([m.collected, -m.refunds]),
            },
          })),
          totals: { method: "Total", count, collected, refunds, net: sumAmounts([collected, -refunds]) },
        },
        {
          title: "Payments and refunds",
          note: truncationNote(rows.data, "entries") ?? "Refunds are shown as negative amounts.",
          columns: [
            { key: "received", header: "Received", width: 22 },
            { key: "reference", header: "Entry", width: 18 },
            { key: "applies", header: "For", width: 24 },
            { key: "method", header: "Method", width: 14 },
            { key: "kind", header: "Type", width: 10 },
            { key: "refno", header: "Reference no.", width: 18 },
            { key: "amount", header: "Amount", type: "money" },
          ],
          rows: list.map(
            (p): ExportRow => ({
              to: p.sale_id ? `/admin/sales/${p.sale_id}` : p.booking_id ? `/admin/reservations/${p.booking_id}` : undefined,
              values: {
                received: formatDateTime(p.paid_at),
                reference: p.is_sample ? `${p.reference} (sample)` : p.reference,
                applies: p.sale ? p.sale.reference : p.booking ? `Reservation ${p.booking.reference}` : null,
                method: paymentMethodLabels[p.method] ?? p.method,
                kind: p.kind === "refund" ? "Refund" : "Payment",
                refno: p.reference_no,
                amount: p.kind === "refund" ? -Number(p.amount) : Number(p.amount),
              },
            }),
          ),
          totals: {
            received: `Net total (${list.length.toLocaleString("en-PH")})`,
            amount: sumAmounts(list.map((p) => (p.kind === "refund" ? -Number(p.amount) : Number(p.amount)))),
          },
        },
      ],
      chart: {
        title: "Collected by payment method",
        summary: `Payments collected by method, ${formatPeso(collected)} in total from ${count} payments.`,
        asImage: false,
        element: (
          <RankedBars
            items={[...methods.data]
              .sort((a, b) => b.collected - a.collected)
              .map((m) => ({
                key: m.method,
                label: paymentMethodLabels[m.method] ?? m.method,
                value: m.collected,
                color: paymentMethodColors[m.method],
                detail: `${plural(m.payment_count, "payment")}`,
              }))}
            showShare
            valueNoun="collected"
          />
        ),
        tableIndex: 0,
        empty: collected === 0 && refunds === 0,
        emptyTitle: "No payments received in this period",
      },
    };
  }, [rows.data, methods.data]);

  return <ReportView def={def} range={range} state={state} body={body} />;
}

/** Shows the report with the given id for the range. */
export function ReportBodyFor({ def, range }: BodyProps) {
  switch (def.id) {
    case "daily-sales":
      return <SalesSeriesReport def={def} range={range} bucket="day" withTransactions />;
    case "weekly-sales":
      return <SalesSeriesReport def={def} range={range} bucket="week" />;
    case "monthly-sales":
      return <SalesSeriesReport def={def} range={range} bucket="month" />;
    case "annual-sales":
      return <SalesSeriesReport def={def} range={range} bucket="year" />;
    case "event-revenue":
      return <CategoryReport def={def} range={range} category="event" />;
    case "restaurant-sales":
      return <CategoryReport def={def} range={range} category="restaurant" />;
    case "expenses":
      return <ExpenseReport def={def} range={range} />;
    case "profit-and-loss":
      return <ProfitAndLossReport def={def} range={range} />;
    case "customer-performance":
      return <CustomerReport def={def} range={range} />;
    case "payment-collection":
      return <PaymentCollectionReport def={def} range={range} />;
  }
}
