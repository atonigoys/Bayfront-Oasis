import * as React from "react";
import { Link, useSearchParams } from "react-router";
import { DateRangeFilter, useDateRangeParam } from "@/components/admin/DateRangeFilter";
import { FilterBar, PageHeader } from "@/components/admin/PageHeader";
import { Delta, StatTile } from "@/components/admin/StatTile";
import {
  ChartCard,
  RankedBars,
  SegmentedBar,
  type SeriesDef,
  type SeriesRow,
  TimeSeriesChart,
} from "@/components/charts";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/input";
import {
  totalSeries,
  useMenuCategories,
  usePaymentMethods,
  useReportSummary,
  useRevenueSeries,
  useTopProducts,
} from "@/features/reports/api";
import {
  bucketAdverb,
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
} from "@/features/reports/chartData";
import { captions } from "@/features/reports/definitions";
import {
  chartColors,
  measureColors,
  paymentMethodColors,
  paymentMethodLabels,
  productKindLabels,
  saleCategoryColors,
} from "@/lib/constants";
import {
  type Bucket,
  bucketFor,
  diffInDays,
  endOfYear,
  formatDateRange,
  previousRange,
  startOfYear,
  todayInManila,
} from "@/lib/dates";
import { compareAmounts, formatNumber, formatPercent, formatPeso } from "@/lib/money";
import { plural } from "@/lib/utils";
import type { SaleCategory } from "@/types/domain";

type Grouping = "auto" | Bucket;
const groupings: { value: Grouping; label: string }[] = [
  { value: "auto", label: "Automatic grouping" },
  { value: "day", label: "Daily" },
  { value: "week", label: "Weekly" },
  { value: "month", label: "Monthly" },
  { value: "year", label: "Yearly" },
];

/** The reporting function limits daily figures to about two years. */
const MAX_DAILY_SPAN = 800;

const monthNames = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

const recordLink = (
  <Button asChild variant="outline" size="sm">
    <Link to="/admin/sales/new">Record a transaction</Link>
  </Button>
);

export default function AnalyticsPage() {
  const [params, setParams] = useSearchParams();
  const [selection, setSelection] = useDateRangeParam("last30");
  const range = selection.range;
  const previous = React.useMemo(() => previousRange(range), [range]);
  const today = todayInManila();

  const groupParam = params.get("group");
  const grouping: Grouping = groupings.some((g) => g.value === groupParam) ? (groupParam as Grouping) : "auto";
  const categoryParam = params.get("category");
  const category: SaleCategory | null = categoryOrder.includes(categoryParam as SaleCategory)
    ? (categoryParam as SaleCategory)
    : null;

  function setParam(key: string, value: string | null) {
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (value) next.set(key, value);
        else next.delete(key);
        return next;
      },
      { replace: true },
    );
  }

  const days = diffInDays(range.from, range.to) + 1;
  const dailyTooLong = grouping === "day" && days > MAX_DAILY_SPAN;
  const bucket: Bucket = grouping === "auto" || dailyTooLong ? bucketFor(range) : grouping;

  const summary = useReportSummary(range, previous);
  const series = useRevenueSeries(range, bucket, category);
  const allSeries = useRevenueSeries(range, bucket, null);
  const previousSeries = useRevenueSeries(previous, bucket, category, category !== null);
  const methods = usePaymentMethods(range);
  const topProducts = useTopProducts(range, 10);
  const menuCategories = useMenuCategories(range);

  const thisYear = React.useMemo(() => ({ from: startOfYear(today), to: endOfYear(today) }), [today]);
  const lastYear = React.useMemo(() => {
    const start = `${Number(today.slice(0, 4)) - 1}-01-01`;
    return { from: start, to: endOfYear(start) };
  }, [today]);
  const thisYearSeries = useRevenueSeries(thisYear, "month", category);
  const lastYearSeries = useRevenueSeries(lastYear, "month", category);

  // Headline figures: for one category they come from that category's series; otherwise from the period summary.
  const points = React.useMemo(() => series.data ?? [], [series.data]);
  const totals = totalSeries(points);
  const previousTotals = previousSeries.data ? totalSeries(previousSeries.data) : null;
  const current = summary.data?.current;
  const earlier = summary.data?.previous ?? null;

  const headline = category
    ? {
        loading: series.isPending,
        revenue: totals.revenue,
        revenuePrev: previousTotals?.revenue ?? null,
        transactions: totals.transactions,
        transactionsPrev: previousTotals?.transactions ?? null,
        collected: totals.collected,
        collectedPrev: previousTotals?.collected ?? null,
      }
    : {
        loading: summary.isPending,
        revenue: current?.gross_revenue ?? 0,
        revenuePrev: earlier?.gross_revenue ?? null,
        transactions: current?.transactions ?? 0,
        transactionsPrev: earlier?.transactions ?? null,
        collected: current?.collected ?? 0,
        collectedPrev: earlier?.collected ?? null,
      };
  const average = headline.transactions > 0 ? headline.revenue / headline.transactions : null;
  const averagePrev =
    headline.revenuePrev !== null && headline.transactionsPrev ? headline.revenuePrev / headline.transactionsPrev : null;
  const comparedWith = `vs ${formatDateRange(previous.from, previous.to)}`;
  const scope = category ? categoryPlural[category] : "All categories";
  const headlineError = category ? series.error : summary.error;

  // Revenue over time
  const revenueSeries: SeriesDef[] = [
    {
      key: "revenue",
      label: category ? `${categoryPlural[category]} revenue` : "Gross revenue",
      color: category ? saleCategoryColors[category] : measureColors.revenue,
    },
  ];
  const revenueRows = React.useMemo(() => toSeriesRows(points), [points]);

  // Category split over time and for the period (all categories)
  const allPoints = React.useMemo(() => allSeries.data ?? [], [allSeries.data]);
  const allTotals = totalSeries(allPoints);
  const allRows = React.useMemo(() => toSeriesRows(allPoints), [allPoints]);
  const split = categoryOrder.map((c) => ({
    key: c,
    label: categoryPlural[c],
    value: current ? categoryRevenue(current, c) : 0,
    color: saleCategoryColors[c],
  }));

  // This year against last year, month by month
  const yearNow = today.slice(0, 4);
  const yearBefore = lastYear.from.slice(0, 4);
  const currentMonth = Number(today.slice(5, 7));
  const yearRows: SeriesRow[] = React.useMemo(() => {
    const now = new Map((thisYearSeries.data ?? []).map((p) => [p.bucket.slice(5, 7), p.revenue]));
    const before = new Map((lastYearSeries.data ?? []).map((p) => [p.bucket.slice(5, 7), p.revenue]));
    return monthNames.map((_, i) => {
      const key = String(i + 1).padStart(2, "0");
      return {
        x: key,
        // Months that have not started yet have no figure, which is not the same as zero.
        current: i + 1 <= currentMonth ? (now.get(key) ?? 0) : null,
        previous: before.get(key) ?? 0,
      };
    });
  }, [thisYearSeries.data, lastYearSeries.data, currentMonth]);
  const yearSeries: SeriesDef[] = [
    { key: "current", label: yearNow, color: category ? saleCategoryColors[category] : measureColors.revenue },
    { key: "previous", label: yearBefore, color: chartColors.inkMuted, dashed: true },
  ];
  const yearTotalNow = yearRows.reduce((sum, r) => sum + (typeof r.current === "number" ? r.current : 0), 0);
  const yearTotalBefore = yearRows.reduce((sum, r) => sum + (typeof r.previous === "number" ? r.previous : 0), 0);
  const formatMonth = (x: string, style: "axis" | "full") => {
    const name = monthNames[Number(x) - 1] ?? x;
    return style === "axis" ? name.slice(0, 3) : name;
  };

  // Collections by payment method
  const methodRows = methods.data ?? [];
  const collectedTotal = methodRows.reduce((sum, m) => sum + m.collected, 0);
  const refundTotal = methodRows.reduce((sum, m) => sum + m.refunds, 0);
  const methodCount = methodRows.reduce((sum, m) => sum + m.payment_count, 0);

  const productRows = topProducts.data ?? [];
  const menuRows = menuCategories.data ?? [];
  const menuTotal = menuRows.reduce((sum, m) => sum + m.revenue, 0);

  const splitVariant = allPoints.length > 40 ? "line" : "stacked";

  return (
    <>
      <PageHeader
        title="Revenue analytics"
        description="How much was sold, when, and in which part of the business. Revenue is counted on the date of the sale; collections are shown separately."
      />

      <FilterBar>
        <DateRangeFilter value={selection} onChange={setSelection} />
        <div className="w-48">
          <Select
            aria-label="Group figures by"
            value={grouping}
            onChange={(e) => setParam("group", e.target.value === "auto" ? null : e.target.value)}
          >
            {groupings.map((g) => (
              <option key={g.value} value={g.value}>
                {g.label}
              </option>
            ))}
          </Select>
        </div>
        <div className="w-44">
          <Select
            aria-label="Business category"
            value={category ?? ""}
            onChange={(e) => setParam("category", e.target.value || null)}
          >
            <option value="">All categories</option>
            {categoryOrder.map((c) => (
              <option key={c} value={c}>
                {categoryPlural[c]}
              </option>
            ))}
          </Select>
        </div>
        <p className="text-[13px] text-muted">
          {dailyTooLong
            ? `Daily figures cover up to about two years, so this range is shown ${bucketAdverb[bucket]}.`
            : `${plural(days, "day")}, shown ${bucketAdverb[bucket]}.`}
        </p>
      </FilterBar>

      <section aria-label="Headline figures" className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile
          emphasis
          className="sm:col-span-2 xl:col-span-1"
          loading={headline.loading}
          label={category ? `${categoryPlural[category]} revenue` : "Gross revenue"}
          value={headlineError ? "—" : formatPeso(headline.revenue)}
          delta={
            headlineError ? null : (
              <Delta current={headline.revenue} previous={headline.revenuePrev} comparedWith={comparedWith} />
            )
          }
          hint={captions.grossRevenue}
        />
        <StatTile
          loading={headline.loading}
          label="Transactions"
          value={headlineError ? "—" : formatNumber(headline.transactions)}
          delta={
            headlineError ? null : (
              <Delta
                current={headline.transactions}
                previous={headline.transactionsPrev}
                comparedWith={comparedWith}
                formatValue={(n) => formatNumber(n)}
              />
            )
          }
          hint="Sales dated in the period, not counting voided ones."
        />
        <StatTile
          loading={headline.loading}
          label="Average per transaction"
          value={headlineError || average === null ? "—" : formatPeso(average)}
          delta={
            headlineError || average === null ? null : (
              <Delta current={average} previous={averagePrev} comparedWith={comparedWith} />
            )
          }
          hint="Revenue divided by the number of transactions."
        />
        <StatTile
          loading={headline.loading}
          label={category ? `Collected on ${categoryPlural[category].toLowerCase()} sales` : "Collected"}
          value={headlineError ? "—" : formatPeso(headline.collected)}
          delta={
            headlineError ? null : (
              <Delta current={headline.collected} previous={headline.collectedPrev} comparedWith={comparedWith} />
            )
          }
          hint={
            category
              ? "Payments received in the period on sales of this category. Not the same as revenue."
              : `${captions.collected} Not the same as revenue.`
          }
        />
      </section>

      <div className="mb-4 grid gap-4">
        <ChartCard
          title={`${category ? `${categoryPlural[category]} revenue` : "Revenue"} over time`}
          description={`${scope}, ${formatDateRange(range.from, range.to)}, by ${bucketNoun[bucket].toLowerCase()}.`}
          summary={`${category ? `${categoryPlural[category]} revenue` : "Gross revenue"} by ${bucketNoun[bucket].toLowerCase()} from ${formatDateRange(range.from, range.to)}: ${formatPeso(totals.revenue)} in total across ${formatNumber(totals.transactions)} transactions.`}
          loading={series.isPending}
          error={series.isError ? series.error : undefined}
          onRetry={() => void series.refetch()}
          empty={totals.revenue === 0}
          emptyTitle="No sales in this period"
          emptyDescription="Choose a different period or category, or record a transaction."
          emptyAction={recordLink}
          stale={series.isPlaceholderData}
          table={{
            caption: `Revenue by ${bucketNoun[bucket].toLowerCase()}`,
            columns: [{ header: bucketNoun[bucket] }, { header: "Transactions", numeric: true }, { header: "Revenue", numeric: true }],
            rows: points.map((p) => [bucketLabel(p.bucket, bucket), formatNumber(p.transactions), formatPeso(p.revenue)]),
            footer: ["Total", formatNumber(totals.transactions), formatPeso(totals.revenue)],
          }}
        >
          <TimeSeriesChart
            data={revenueRows}
            series={revenueSeries}
            variant={seriesVariant(points.length)}
            formatX={bucketFormatter(bucket)}
            height={300}
          />
        </ChartCard>

        <ChartCard
          title={`${yearNow} compared with ${yearBefore}`}
          description={`${scope}, revenue by month. This comparison always covers the two calendar years, whatever period is selected above.`}
          summary={`${category ? `${categoryPlural[category]} revenue` : "Gross revenue"} by month: ${formatPeso(yearTotalNow)} so far in ${yearNow}, ${formatPeso(yearTotalBefore)} in ${yearBefore}.`}
          legend={yearSeries.map((s) => ({ label: s.label, color: s.color, mark: "line" as const, dashed: s.dashed }))}
          loading={thisYearSeries.isPending || lastYearSeries.isPending}
          error={thisYearSeries.isError ? thisYearSeries.error : lastYearSeries.isError ? lastYearSeries.error : undefined}
          onRetry={() => {
            void thisYearSeries.refetch();
            void lastYearSeries.refetch();
          }}
          empty={yearTotalNow === 0 && yearTotalBefore === 0}
          emptyTitle={`No sales in ${yearBefore} or ${yearNow}`}
          stale={thisYearSeries.isPlaceholderData || lastYearSeries.isPlaceholderData}
          table={{
            caption: `Revenue by month, ${yearBefore} and ${yearNow}`,
            columns: [
              { header: "Month" },
              { header: yearBefore, numeric: true },
              { header: yearNow, numeric: true },
              { header: "Change", numeric: true },
            ],
            rows: yearRows.map((r) => {
              const now = typeof r.current === "number" ? r.current : null;
              const before = typeof r.previous === "number" ? r.previous : 0;
              const change = now === null ? null : compareAmounts(now, before);
              return [
                formatMonth(r.x, "full"),
                formatPeso(before),
                now === null ? "—" : formatPeso(now),
                change === null
                  ? "—"
                  : change.fromZero
                    ? "From zero"
                    : change.ratio === null
                      ? "—"
                      : `${change.ratio > 0 ? "+" : ""}${formatPercent(change.ratio)}`,
              ];
            }),
            footer: ["Total", formatPeso(yearTotalBefore), formatPeso(yearTotalNow), ""],
          }}
        >
          <TimeSeriesChart data={yearRows} series={yearSeries} variant="line" formatX={formatMonth} height={260} />
        </ChartCard>
      </div>

      <h2 className="mb-1 mt-8 text-sm font-medium text-charcoal">Across the business</h2>
      <p className="mb-4 max-w-3xl text-[13px] leading-relaxed text-muted">
        {category
          ? `The sections below compare all categories for ${formatDateRange(range.from, range.to)}. The category filter does not narrow them.`
          : `All categories, ${formatDateRange(range.from, range.to)}.`}
      </p>

      <div className="mb-4 grid gap-4 lg:grid-cols-3">
        <ChartCard
          className="lg:col-span-2"
          title="Restaurant and event revenue over time"
          description={`Gross revenue by ${bucketNoun[bucket].toLowerCase()} and business category.`}
          summary={`Gross revenue by ${bucketNoun[bucket].toLowerCase()}, split by category. Restaurant ${formatPeso(allTotals.restaurant)}, events ${formatPeso(allTotals.event)}, other ${formatPeso(allTotals.other)}.`}
          legend={
            splitVariant === "line"
              ? categorySeries.map((s) => ({ label: s.label, color: s.color, mark: "line" as const }))
              : categoryLegend
          }
          loading={allSeries.isPending}
          error={allSeries.isError ? allSeries.error : undefined}
          onRetry={() => void allSeries.refetch()}
          empty={allTotals.revenue === 0}
          emptyTitle="No sales in this period"
          emptyAction={recordLink}
          stale={allSeries.isPlaceholderData}
          table={{
            caption: `Revenue by ${bucketNoun[bucket].toLowerCase()} and category`,
            columns: [
              { header: bucketNoun[bucket] },
              { header: "Restaurant", numeric: true },
              { header: "Events", numeric: true },
              { header: "Other", numeric: true },
              { header: "Gross revenue", numeric: true },
            ],
            rows: allPoints.map((p) => [
              bucketLabel(p.bucket, bucket),
              formatPeso(p.restaurant),
              formatPeso(p.event),
              formatPeso(p.other),
              formatPeso(p.revenue),
            ]),
            footer: [
              "Total",
              formatPeso(allTotals.restaurant),
              formatPeso(allTotals.event),
              formatPeso(allTotals.other),
              formatPeso(allTotals.revenue),
            ],
          }}
        >
          <TimeSeriesChart
            data={allRows}
            series={categorySeries}
            variant={splitVariant}
            formatX={bucketFormatter(bucket)}
            totalLabel="Gross revenue"
            height={280}
          />
        </ChartCard>

        <ChartCard
          title="Revenue by business category"
          description="Each category's share of gross revenue in the period."
          summary={`Gross revenue by category: ${split.map((s) => `${s.label} ${formatPeso(s.value)}`).join(", ")}.`}
          loading={summary.isPending}
          error={summary.isError ? summary.error : undefined}
          onRetry={() => void summary.refetch()}
          empty={!!current && current.gross_revenue === 0}
          emptyTitle="No sales in this period"
          stale={summary.isPlaceholderData}
          asImage={false}
        >
          <SegmentedBar segments={split} />
        </ChartCard>
      </div>

      <div className="mb-4 grid gap-4 lg:grid-cols-2">
        <ChartCard
          title="Payments collected, by method"
          description="Money received in the period, by how it was paid. These are collections, not revenue."
          summary={`Payments collected by method, ${formatPeso(collectedTotal)} in total from ${formatNumber(methodCount)} payments.`}
          loading={methods.isPending}
          error={methods.isError ? methods.error : undefined}
          onRetry={() => void methods.refetch()}
          empty={collectedTotal === 0 && refundTotal === 0}
          emptyTitle="No payments received in this period"
          stale={methods.isPlaceholderData}
          asImage={false}
          table={{
            caption: "Payments collected by method",
            columns: [
              { header: "Method" },
              { header: "Payments", numeric: true },
              { header: "Collected", numeric: true },
              { header: "Refunds", numeric: true },
            ],
            rows: methodRows.map((m) => [
              paymentMethodLabels[m.method] ?? m.method,
              formatNumber(m.payment_count),
              formatPeso(m.collected),
              formatPeso(m.refunds),
            ]),
            footer: ["Total", formatNumber(methodCount), formatPeso(collectedTotal), formatPeso(refundTotal)],
          }}
          footnote={refundTotal > 0 ? `${formatPeso(refundTotal)} was refunded in the same period; see the table view.` : undefined}
        >
          <RankedBars
            items={[...methodRows]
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
        </ChartCard>

        <ChartCard
          title="Sales by menu category"
          description="Items sold in the period, grouped by menu category. Line totals, before any discount on the whole transaction."
          summary={`Item sales by menu category, ${formatPeso(menuTotal)} in total.`}
          loading={menuCategories.isPending}
          error={menuCategories.isError ? menuCategories.error : undefined}
          onRetry={() => void menuCategories.refetch()}
          empty={menuRows.length === 0}
          emptyTitle="No items sold in this period"
          stale={menuCategories.isPlaceholderData}
          asImage={false}
          table={{
            caption: "Sales by menu category",
            columns: [
              { header: "Menu category" },
              { header: "Kind" },
              { header: "Quantity", numeric: true },
              { header: "Sales", numeric: true },
            ],
            rows: menuRows.map((m) => [
              m.category_name,
              m.kind ? productKindLabels[m.kind] : "—",
              formatNumber(m.quantity, 2),
              formatPeso(m.revenue),
            ]),
            footer: ["Total", "", "", formatPeso(menuTotal)],
          }}
        >
          <RankedBars
            items={menuRows.map((m) => ({
              key: m.category_id ?? m.category_name,
              label: m.category_name,
              value: m.revenue,
              detail: `${formatNumber(m.quantity, 2)} sold`,
            }))}
            showShare
            valueNoun="in sales"
          />
        </ChartCard>
      </div>

      <ChartCard
        title="Top-selling items"
        description="The ten menu items with the highest sales in the period. Line totals, before any discount on the whole transaction; event packages are not included."
        summary={`The ${productRows.length} best-selling items by sales value.`}
        loading={topProducts.isPending}
        error={topProducts.isError ? topProducts.error : undefined}
        onRetry={() => void topProducts.refetch()}
        empty={productRows.length === 0}
        emptyTitle="No items sold in this period"
        stale={topProducts.isPlaceholderData}
        asImage={false}
        table={{
          caption: "Top-selling items",
          columns: [
            { header: "Item" },
            { header: "Menu category" },
            { header: "Quantity", numeric: true },
            { header: "Transactions", numeric: true },
            { header: "Sales", numeric: true },
          ],
          rows: productRows.map((p) => [
            p.name,
            p.category_name ?? "—",
            formatNumber(p.quantity, 2),
            formatNumber(p.sale_count),
            formatPeso(p.revenue),
          ]),
        }}
      >
        <RankedBars
          items={productRows.map((p, i) => ({
            key: `${p.product_id ?? "custom"}-${p.name}-${i}`,
            label: p.name,
            value: p.revenue,
            detail: `${formatNumber(p.quantity, 2)} sold${p.category_name ? ` · ${p.category_name}` : ""}`,
          }))}
          valueNoun="in sales"
        />
      </ChartCard>
    </>
  );
}
