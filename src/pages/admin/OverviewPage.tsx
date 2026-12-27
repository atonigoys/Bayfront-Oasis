import {
  Banknote,
  BellRing,
  CalendarCheck2,
  CalendarHeart,
  CalendarPlus,
  CalendarRange,
  HandCoins,
  Hourglass,
  Landmark,
  PhilippinePeso,
  Plus,
  Receipt,
  RefreshCw,
  Sun,
  TrendingUp,
} from "lucide-react";
import * as React from "react";
import { Link } from "react-router";
import { PageHeader } from "@/components/admin/PageHeader";
import { Delta, StatTile } from "@/components/admin/StatTile";
import { ChartCard, SegmentedBar, TimeSeriesChart } from "@/components/charts";
import { Button } from "@/components/ui/button";
import { Card, ErrorState } from "@/components/ui/display";
import { useAuth, useProfile } from "@/features/auth/AuthProvider";
import {
  totalSeries,
  useActiveBookings,
  useDashboardOverview,
  useRefreshReports,
  useRevenueSeries,
} from "@/features/reports/api";
import {
  bucketFormatter,
  bucketLabel,
  categoryLegend,
  categoryRevenue,
  categoryOrder,
  categoryPlural,
  categorySeries,
  toSeriesRows,
} from "@/features/reports/chartData";
import { captions, formatClock } from "@/features/reports/definitions";
import {
  OpenBalancesPanel,
  PendingRequestsPanel,
  TodayReservationsPanel,
  UpcomingReservationsPanel,
} from "@/features/reports/OperationsPanels";
import { saleCategoryColors } from "@/lib/constants";
import { addDays, formatDate, formatDateRange, todayInManila } from "@/lib/dates";
import { formatNumber, formatPeso } from "@/lib/money";
import { cn, plural } from "@/lib/utils";

/** When the figures were last read, and a button that reads them again. */
function RefreshControl({ updatedAt }: { updatedAt: number }) {
  const { refresh, refreshing: fetching } = useRefreshReports();
  return (
    <div className="flex items-center gap-2">
      <span className="text-xs text-muted" aria-live="polite">
        {updatedAt > 0 ? `Updated ${formatClock(updatedAt)}` : "Loading figures"}
      </span>
      <Button variant="outline" size="sm" disabled={fetching} onClick={() => void refresh()}>
        <RefreshCw className={cn(fetching && "animate-spin")} aria-hidden />
        Refresh
      </Button>
    </div>
  );
}

function QuickActions() {
  return (
    <>
      <Button asChild variant="outline">
        <Link to="/admin/reservations?new=1">
          <CalendarPlus aria-hidden />
          New reservation
        </Link>
      </Button>
      <Button asChild>
        <Link to="/admin/sales/new">
          <Plus aria-hidden />
          New transaction
        </Link>
      </Button>
    </>
  );
}

const sectionHeading = "mb-3 font-serif text-xl leading-snug text-espresso";

function ExecutiveOverview() {
  const today = todayInManila();
  const overview = useDashboardOverview();
  const trendRange = React.useMemo(() => ({ from: addDays(today, -29), to: today }), [today]);
  const trend = useRevenueSeries(trendRange, "day", null);

  const data = overview.data;
  const loading = overview.isPending;
  const month = data?.month;
  const noSales = data ? data.record_counts.sales === 0 : false;

  const trendPoints = React.useMemo(() => trend.data ?? [], [trend.data]);
  const trendTotals = totalSeries(trendPoints);
  const trendRows = React.useMemo(() => toSeriesRows(trendPoints), [trendPoints]);

  const split = categoryOrder.map((category) => ({
    key: category,
    label: categoryPlural[category],
    value: month ? categoryRevenue(month.current, category) : 0,
    color: saleCategoryColors[category],
  }));

  return (
    <>
      <PageHeader
        title="Overview"
        description={`Revenue, collections, costs and reservations as of ${formatDate(today, "long")}. Every figure is calculated from recorded transactions, payments and expenses.`}
        actions={
          <>
            <RefreshControl updatedAt={overview.dataUpdatedAt} />
            <QuickActions />
          </>
        }
      />

      {overview.isError ? (
        <Card className="mb-6">
          <ErrorState error={overview.error} onRetry={() => void overview.refetch()} title="The figures could not be loaded" />
        </Card>
      ) : (
        <>
          {noSales ? (
            <Card className="mb-6 flex flex-wrap items-center justify-between gap-4 p-5">
              <div className="max-w-2xl">
                <p className="text-[15px] font-semibold text-charcoal">No transactions recorded yet</p>
                <p className="mt-1 text-sm leading-relaxed text-muted">
                  These figures are calculated from recorded sales, payments and expenses, so they read zero until the
                  first transaction is entered.
                </p>
              </div>
              <Button asChild>
                <Link to="/admin/sales/new">Record a transaction</Link>
              </Button>
            </Card>
          ) : null}

          <section aria-labelledby="overview-revenue" className={cn("mb-6 transition-opacity", overview.isRefetching && "opacity-70")}>
            <h2 id="overview-revenue" className={sectionHeading}>
              Revenue
            </h2>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <StatTile
                className="sm:col-span-2"
                emphasis
                loading={loading}
                label="Revenue this month"
                icon={PhilippinePeso}
                value={formatPeso(month?.current.gross_revenue ?? 0)}
                delta={
                  month ? (
                    <Delta
                      current={month.current.gross_revenue}
                      previous={month.previous?.gross_revenue}
                      comparedWith="vs the same days last month"
                    />
                  ) : null
                }
                hint={month ? `${formatDateRange(month.from, month.to)}. ${captions.grossRevenue}` : captions.grossRevenue}
                to="/admin/sales?range=thisMonth"
              />
              <StatTile
                loading={loading}
                label="Revenue today"
                icon={Sun}
                value={formatPeso(data?.today.current.gross_revenue ?? 0)}
                delta={
                  data ? (
                    <Delta
                      current={data.today.current.gross_revenue}
                      previous={data.today.previous?.gross_revenue}
                      comparedWith="vs yesterday"
                    />
                  ) : null
                }
                to="/admin/sales?range=today"
              />
              <StatTile
                loading={loading}
                label="Revenue this week"
                icon={CalendarRange}
                value={formatPeso(data?.week.current.gross_revenue ?? 0)}
                delta={
                  data ? (
                    <Delta
                      current={data.week.current.gross_revenue}
                      previous={data.week.previous?.gross_revenue}
                      comparedWith="vs the same days last week"
                    />
                  ) : null
                }
                hint="Monday to today."
                to="/admin/sales?range=thisWeek"
              />
              <StatTile
                loading={loading}
                label="Annual revenue"
                icon={CalendarCheck2}
                value={formatPeso(data?.year.current.gross_revenue ?? 0)}
                delta={
                  data ? (
                    <Delta
                      current={data.year.current.gross_revenue}
                      previous={data.year.previous?.gross_revenue}
                      comparedWith="vs the same period last year"
                    />
                  ) : null
                }
                hint="January 1 to today."
                to="/admin/sales?range=thisYear"
              />
              <StatTile
                loading={loading}
                label="Total revenue"
                icon={Landmark}
                value={formatPeso(data?.all_time.current.gross_revenue ?? 0)}
                hint={
                  data?.record_counts.first_sale_date
                    ? `All recorded sales since ${formatDate(data.record_counts.first_sale_date)}.`
                    : "All recorded sales."
                }
                to="/admin/reports/annual-sales"
              />
              <StatTile
                loading={loading}
                label="Transactions this month"
                icon={Receipt}
                value={formatNumber(month?.current.transactions ?? 0)}
                delta={
                  month ? (
                    <Delta
                      current={month.current.transactions}
                      previous={month.previous?.transactions}
                      comparedWith="vs the same days last month"
                      formatValue={(n) => formatNumber(n)}
                    />
                  ) : null
                }
                hint={data ? `${formatNumber(data.all_time.current.transactions)} recorded in total.` : undefined}
                to="/admin/sales?range=thisMonth"
              />
              <StatTile
                loading={loading}
                label="Collected this month"
                icon={HandCoins}
                value={formatPeso(month?.current.collected ?? 0)}
                delta={
                  month ? (
                    <Delta
                      current={month.current.collected}
                      previous={month.previous?.collected}
                      comparedWith="vs the same days last month"
                    />
                  ) : null
                }
                hint={`${captions.collected} Not the same as revenue.`}
                to="/admin/reports/payment-collection"
              />
            </div>
          </section>

          <section aria-labelledby="overview-position" className={cn("mb-6 transition-opacity", overview.isRefetching && "opacity-70")}>
            <h2 id="overview-position" className={sectionHeading}>
              Profit, costs and reservations
            </h2>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-6">
              <StatTile
                className="lg:col-span-2"
                loading={loading}
                label="Estimated net profit this month"
                icon={TrendingUp}
                value={formatPeso(month?.current.net_profit ?? 0)}
                delta={
                  month ? (
                    <Delta
                      current={month.current.net_profit}
                      previous={month.previous?.net_profit}
                      comparedWith="vs the same days last month"
                    />
                  ) : null
                }
                hint={captions.netProfit}
                to="/admin/financials"
              />
              <StatTile
                className="lg:col-span-2"
                loading={loading}
                label="Operational expenses this month"
                icon={Banknote}
                value={formatPeso(month?.current.expenses ?? 0)}
                delta={
                  month ? (
                    <Delta
                      current={month.current.expenses}
                      previous={month.previous?.expenses}
                      comparedWith="vs the same days last month"
                      upIsBad
                    />
                  ) : null
                }
                hint={data ? `${formatPeso(data.year.current.expenses)} so far this year.` : undefined}
                to="/admin/expenses"
              />
              <StatTile
                className="lg:col-span-2"
                loading={loading}
                label="Outstanding payments"
                icon={Hourglass}
                value={formatPeso(data?.receivables.total ?? 0)}
                hint={
                  data
                    ? `Unpaid balance on ${plural(data.receivables.count, "transaction")}, whatever the date.`
                    : undefined
                }
                to="/admin/financials#receivables"
              />
              <StatTile
                className="lg:col-span-3"
                loading={loading}
                label="Confirmed bookings"
                icon={CalendarHeart}
                value={formatNumber(data?.bookings.confirmed_upcoming ?? 0)}
                hint={
                  data
                    ? `Confirmed for today or later. ${formatNumber(data.bookings.today)} on today's schedule.`
                    : undefined
                }
                to="/admin/reservations?status=confirmed"
              />
              <StatTile
                className="lg:col-span-3"
                loading={loading}
                label="Pending reservations"
                icon={BellRing}
                value={formatNumber(data?.bookings.pending ?? 0)}
                hint={
                  data
                    ? data.bookings.pending_overdue > 0
                      ? `Waiting for an answer. ${formatNumber(data.bookings.pending_overdue)} past the requested date.`
                      : "Waiting for an answer."
                    : undefined
                }
                to="/admin/reservations?status=pending"
              />
            </div>
          </section>
        </>
      )}

      <div className="mb-6 grid gap-4 lg:grid-cols-3">
        <ChartCard
          className="lg:col-span-2"
          title="Revenue, last 30 days"
          description={`Gross revenue by day and business category, ${formatDateRange(trendRange.from, trendRange.to)}.`}
          summary={`Daily gross revenue for the last 30 days, split by restaurant, events and other. Total ${formatPeso(trendTotals.revenue)} from ${formatNumber(trendTotals.transactions)} transactions.`}
          legend={categoryLegend}
          loading={trend.isPending}
          error={trend.isError ? trend.error : undefined}
          onRetry={() => void trend.refetch()}
          empty={trendTotals.revenue === 0}
          emptyTitle="No sales in the last 30 days"
          emptyDescription="Revenue appears here as transactions are recorded."
          emptyAction={
            <Button asChild variant="outline" size="sm">
              <Link to="/admin/sales/new">Record a transaction</Link>
            </Button>
          }
          stale={trend.isRefetching}
          action={
            <Link to="/admin/analytics" className="text-[13px] text-gold-deep underline-offset-4 hover:underline">
              Revenue analytics
            </Link>
          }
          table={{
            caption: "Gross revenue by day for the last 30 days",
            columns: [
              { header: "Day" },
              { header: "Restaurant", numeric: true },
              { header: "Events", numeric: true },
              { header: "Other", numeric: true },
              { header: "Gross revenue", numeric: true },
            ],
            rows: trendPoints.map((p) => [
              bucketLabel(p.bucket, "day"),
              formatPeso(p.restaurant),
              formatPeso(p.event),
              formatPeso(p.other),
              formatPeso(p.revenue),
            ]),
            footer: [
              "Total",
              formatPeso(trendTotals.restaurant),
              formatPeso(trendTotals.event),
              formatPeso(trendTotals.other),
              formatPeso(trendTotals.revenue),
            ],
          }}
        >
          <TimeSeriesChart
            data={trendRows}
            series={categorySeries}
            variant="stacked"
            formatX={bucketFormatter("day")}
            totalLabel="Gross revenue"
            height={260}
          />
        </ChartCard>

        <ChartCard
          title="Revenue by category, this month"
          description={month ? formatDateRange(month.from, month.to) : undefined}
          summary={`Gross revenue this month by business category: ${split.map((s) => `${s.label} ${formatPeso(s.value)}`).join(", ")}.`}
          loading={loading}
          error={overview.isError ? overview.error : undefined}
          onRetry={() => void overview.refetch()}
          empty={!!month && month.current.gross_revenue === 0}
          emptyTitle="No sales this month yet"
          stale={overview.isRefetching}
          asImage={false}
        >
          <SegmentedBar segments={split} />
        </ChartCard>
      </div>

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
        <TodayReservationsPanel today={today} />
        <PendingRequestsPanel today={today} />
        <UpcomingReservationsPanel today={today} wide className="lg:col-span-2" />
      </div>
    </>
  );
}

function OperationsOverview() {
  const today = todayInManila();
  const profile = useProfile();
  const todayBookings = useActiveBookings(today, today, 12);
  const firstName = profile.full_name.trim().split(/\s+/)[0];

  return (
    <>
      <PageHeader
        title="Overview"
        description={`${firstName ? `${firstName}, here` : "Here"} is what needs attention on ${formatDate(today, "full")}: today's reservations, requests waiting for an answer, the week ahead and unpaid balances.`}
        actions={
          <>
            <RefreshControl updatedAt={todayBookings.dataUpdatedAt} />
            <QuickActions />
          </>
        }
      />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <TodayReservationsPanel today={today} />
        <PendingRequestsPanel today={today} />
        <UpcomingReservationsPanel today={today} />
        <OpenBalancesPanel />
      </div>
    </>
  );
}

/** Administrators see the executive figures; staff see the day's operations, with no revenue or profit. */
export default function OverviewPage() {
  const { isAdmin } = useAuth();
  return isAdmin ? <ExecutiveOverview /> : <OperationsOverview />;
}
