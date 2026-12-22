import type { LegendItem, SeriesDef, SeriesRow } from "@/components/charts";
import { measureColors, saleCategoryColors, saleCategoryLabels } from "@/lib/constants";
import { type Bucket, formatBucket, formatDate } from "@/lib/dates";
import type { FinancialSummary, RevenuePoint, SaleCategory } from "@/types/domain";

/** Business categories in their fixed order. A category keeps its colour on every chart. */
export const categoryOrder: SaleCategory[] = ["restaurant", "event", "other"];

export const categoryPlural: Record<SaleCategory, string> = {
  restaurant: saleCategoryLabels.restaurant,
  event: "Events",
  other: saleCategoryLabels.other,
};

export const categorySeries: SeriesDef[] = categoryOrder.map((category) => ({
  key: category,
  label: categoryPlural[category],
  color: saleCategoryColors[category],
}));

export const categoryLegend: LegendItem[] = categorySeries.map((s) => ({ label: s.label, color: s.color, mark: "block" }));

export const measureSeries: SeriesDef[] = [
  { key: "revenue", label: "Gross revenue", color: measureColors.revenue },
  { key: "collected", label: "Collected", color: measureColors.collected },
  { key: "expenses", label: "Expenses", color: measureColors.expenses },
];

export const measureLegend: LegendItem[] = measureSeries.map((s) => ({ label: s.label, color: s.color, mark: "line" }));

/** Rows for a time-series chart: one per bucket, keyed by the bucket's first day. */
export function toSeriesRows(points: RevenuePoint[]): SeriesRow[] {
  return points.map((p) => ({
    x: p.bucket,
    revenue: p.revenue,
    restaurant: p.restaurant,
    event: p.event,
    other: p.other,
    collected: p.collected,
    refunds: p.refunds,
    expenses: p.expenses,
    transactions: p.transactions,
    net: Math.round((p.revenue - p.refunds - p.expenses) * 100) / 100,
  }));
}

const revenueKey = {
  restaurant: "restaurant_revenue",
  event: "event_revenue",
  other: "other_revenue",
} as const satisfies Record<SaleCategory, keyof FinancialSummary>;

/** Gross revenue of one business category from a period summary. */
export function categoryRevenue(summary: FinancialSummary, category: SaleCategory): number {
  return summary[revenueKey[category]];
}

export const bucketNoun: Record<Bucket, string> = { day: "Day", week: "Week", month: "Month", year: "Year" };
export const bucketAdverb: Record<Bucket, string> = { day: "daily", week: "weekly", month: "monthly", year: "yearly" };

/** A bucket named in full for a table row: "Dec 21, 2026", "Week of Dec 14 – 20, 2026", "December 2026", "2026". */
export function bucketLabel(date: string, bucket: Bucket): string {
  return bucket === "day" ? formatDate(date) : formatBucket(date, bucket, "full");
}

export function bucketFormatter(bucket: Bucket) {
  return (x: string, style: "axis" | "full") => formatBucket(x, bucket, style);
}

/** Lines suit long runs of buckets; bars suit a handful. */
export function seriesVariant(points: number): "line" | "bar" {
  return points > 16 ? "line" : "bar";
}
