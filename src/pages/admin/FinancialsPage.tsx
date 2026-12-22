import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";
import * as React from "react";
import { Link, useLocation } from "react-router";
import { DateRangeFilter, useDateRangeParam } from "@/components/admin/DateRangeFilter";
import { FilterBar, PageHeader } from "@/components/admin/PageHeader";
import { Delta, StatTile } from "@/components/admin/StatTile";
import { PaymentStatusBadge } from "@/components/admin/StatusBadges";
import { ChartCard, RankedBars, TimeSeriesChart } from "@/components/charts";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardHeader,
  EmptyState,
  ErrorState,
  LoadingBlock,
  Pagination,
  SampleBadge,
  Table,
  TD,
  TFoot,
  TH,
  THead,
  TR,
} from "@/components/ui/display";
import {
  sumAmounts,
  totalSeries,
  useDashboardOverview,
  useExpenseCategories,
  useReceivables,
  useReportSummary,
  useRevenueSeries,
} from "@/features/reports/api";
import {
  bucketFormatter,
  bucketLabel,
  bucketNoun,
  categoryOrder,
  categoryPlural,
  categoryRevenue,
  measureLegend,
  measureSeries,
  toSeriesRows,
} from "@/features/reports/chartData";
import { captions, definitions } from "@/features/reports/definitions";
import { expenseCategoryLabels, measureColors, PAGE_SIZE } from "@/lib/constants";
import { bucketFor, diffInDays, formatDate, formatDateRange, previousRange, todayInManila } from "@/lib/dates";
import { compareAmounts, formatNumber, formatPercent, formatPeso } from "@/lib/money";
import { cn, plural } from "@/lib/utils";

/** Change between two amounts, as an arrow and a percentage. Colour follows whether the change is welcome. */
function Change({ current, previous, upIsBad = false }: { current: number; previous: number | null; upIsBad?: boolean }) {
  const change = compareAmounts(current, previous);
  if (change.direction === "none") return <span className="text-faint">—</span>;
  const Icon = change.direction === "up" ? ArrowUpRight : change.direction === "down" ? ArrowDownRight : Minus;
  const good = change.direction === "flat" ? null : (change.direction === "up") !== upIsBad;
  const label = change.fromZero
    ? "From zero"
    : change.direction === "flat"
      ? "No change"
      : `${change.direction === "up" ? "+" : ""}${formatPercent(change.ratio)}`;
  return (
    <span className={cn("inline-flex items-center justify-end gap-0.5", good === null ? "text-muted" : good ? "text-success" : "text-danger")}>
      <Icon className="size-3.5" aria-hidden />
      {label}
    </span>
  );
}

interface StatementLine {
  key: string;
  label: string;
  current: number;
  previous: number | null;
  kind: "line" | "subtotal" | "result" | "note";
  upIsBad?: boolean;
  /** Shown as a deduction: the amount is printed with a minus sign. */
  deduct?: boolean;
}

export default function FinancialsPage() {
  const [selection, setSelection] = useDateRangeParam("thisMonth");
  const range = selection.range;
  const previous = React.useMemo(() => previousRange(range), [range]);
  const bucket = bucketFor(range);
  const today = todayInManila();
  const location = useLocation();

  const summary = useReportSummary(range, previous);
  const series = useRevenueSeries(range, bucket, null);
  const expenseNow = useExpenseCategories(range);
  const expenseBefore = useExpenseCategories(previous);
  const overview = useDashboardOverview();
  const receivables = useReceivables();
  const [page, setPage] = React.useState(0);

  const current = summary.data?.current;
  const earlier = summary.data?.previous ?? null;
  const loading = summary.isPending;
  const comparedWith = `vs ${formatDateRange(previous.from, previous.to)}`;
  const periodLabel = formatDateRange(range.from, range.to);

  // Arriving from "Outstanding payments" on the overview: bring the receivables into view.
  const receivablesReady = !receivables.isPending;
  React.useEffect(() => {
    if (location.hash === "#receivables" && receivablesReady) {
      document.getElementById("receivables")?.scrollIntoView({ block: "start" });
    }
  }, [location.hash, receivablesReady]);

  // Statement: from gross revenue down to estimated net profit.
  const statement: StatementLine[] = React.useMemo(() => {
    if (!current) return [];
    const before = new Map((expenseBefore.data ?? []).map((e) => [e.category, e.amount]));
    const expenseLines: StatementLine[] = (expenseNow.data ?? [])
      .filter((e) => e.amount > 0 || (before.get(e.category) ?? 0) > 0)
      .map((e) => ({
        key: `expense-${e.category}`,
        label: expenseCategoryLabels[e.category] ?? e.category,
        current: e.amount,
        previous: earlier ? (before.get(e.category) ?? 0) : null,
        kind: "line",
        upIsBad: true,
        deduct: true,
      }));
    return [
      ...categoryOrder.map(
        (c): StatementLine => ({
          key: `revenue-${c}`,
          label: `${categoryPlural[c]} revenue`,
          current: categoryRevenue(current, c),
          previous: earlier ? categoryRevenue(earlier, c) : null,
          kind: "line",
        }),
      ),
      { key: "gross", label: "Gross revenue", current: current.gross_revenue, previous: earlier?.gross_revenue ?? null, kind: "subtotal" },
      {
        key: "discounts",
        label: "Discounts given (already deducted from revenue above)",
        current: current.discounts,
        previous: earlier?.discounts ?? null,
        kind: "note",
      },
      { key: "refunds", label: "Less refunds", current: current.refunds, previous: earlier?.refunds ?? null, kind: "line", upIsBad: true, deduct: true },
      ...expenseLines,
      {
        key: "expenses",
        label: "Less total operating expenses",
        current: current.expenses,
        previous: earlier?.expenses ?? null,
        kind: "subtotal",
        upIsBad: true,
        deduct: true,
      },
      { key: "net", label: "Estimated net profit", current: current.net_profit, previous: earlier?.net_profit ?? null, kind: "result" },
    ];
  }, [current, earlier, expenseNow.data, expenseBefore.data]);

  const points = React.useMemo(() => series.data ?? [], [series.data]);
  const totals = totalSeries(points);
  const rows = React.useMemo(() => toSeriesRows(points), [points]);

  const expenseRows = [...(expenseNow.data ?? [])].filter((e) => e.amount > 0).sort((a, b) => b.amount - a.amount);
  const expenseTotal = sumAmounts((expenseNow.data ?? []).map((e) => e.amount));

  const open = receivables.data?.rows ?? [];
  const openTotals = {
    total: sumAmounts(open.map((s) => s.total)),
    paid: sumAmounts(open.map((s) => s.amount_paid)),
    balance: sumAmounts(open.map((s) => s.balance_due)),
  };
  const pageRows = open.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);
  const deposits = overview.data?.deposits_held;

  const amount = (line: StatementLine, value: number) =>
    line.deduct && value !== 0 ? `−${formatPeso(value)}` : formatPeso(value);

  return (
    <>
      <PageHeader
        title="Financial performance"
        description="What was sold, what was actually collected, what is still owed, and what it cost to operate. Net profit is an estimate from the records entered here."
        actions={
          <Button asChild variant="outline">
            <Link to="/admin/reports/profit-and-loss">Profit and loss report</Link>
          </Button>
        }
      />

      <FilterBar>
        <DateRangeFilter value={selection} onChange={setSelection} />
        <p className="text-[13px] text-muted">Compared with the {diffInDays(range.from, range.to) + 1} days before: {formatDateRange(previous.from, previous.to)}.</p>
      </FilterBar>

      {summary.isError ? (
        <Card className="mb-6">
          <ErrorState error={summary.error} onRetry={() => void summary.refetch()} title="The figures could not be loaded" />
        </Card>
      ) : (
        <section
          aria-label="Financial figures for the period"
          className={cn("mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-3 transition-opacity", summary.isPlaceholderData && "opacity-60")}
        >
          <StatTile
            emphasis
            loading={loading}
            label="Estimated net profit"
            value={formatPeso(current?.net_profit ?? 0)}
            delta={current ? <Delta current={current.net_profit} previous={earlier?.net_profit} comparedWith={comparedWith} /> : null}
            hint={captions.netProfit}
          />
          <StatTile
            loading={loading}
            label="Gross revenue"
            value={formatPeso(current?.gross_revenue ?? 0)}
            delta={current ? <Delta current={current.gross_revenue} previous={earlier?.gross_revenue} comparedWith={comparedWith} /> : null}
            hint={captions.grossRevenue}
            to="/admin/analytics"
          />
          <StatTile
            loading={loading}
            label="Collected payments"
            value={formatPeso(current?.collected ?? 0)}
            delta={current ? <Delta current={current.collected} previous={earlier?.collected} comparedWith={comparedWith} /> : null}
            hint={captions.collected}
            to="/admin/reports/payment-collection"
          />
          <StatTile
            loading={loading}
            label="Outstanding receivables"
            value={formatPeso(current?.outstanding ?? 0)}
            delta={
              current ? (
                <Delta current={current.outstanding} previous={earlier?.outstanding} comparedWith={comparedWith} upIsBad />
              ) : null
            }
            hint={
              current
                ? `${captions.outstanding} ${plural(current.open_transactions, "transaction")} still open.`
                : captions.outstanding
            }
          />
          <StatTile
            loading={loading}
            label="Operational expenses"
            value={formatPeso(current?.expenses ?? 0)}
            delta={current ? <Delta current={current.expenses} previous={earlier?.expenses} comparedWith={comparedWith} upIsBad /> : null}
            hint={
              current
                ? `${captions.expenses} ${plural(current.expense_count, "entry", "entries")}.`
                : captions.expenses
            }
            to="/admin/expenses"
          />
          <StatTile
            loading={loading}
            label="Refunds"
            value={formatPeso(current?.refunds ?? 0)}
            delta={current ? <Delta current={current.refunds} previous={earlier?.refunds} comparedWith={comparedWith} upIsBad /> : null}
            hint={captions.refunds}
          />
        </section>
      )}

      <Card className="mb-4">
        <CardHeader
          title="Revenue generated and payments collected are different figures"
          description={definitions.revenueVsCollected}
        />
        <dl className="grid gap-x-8 gap-y-5 p-5 sm:grid-cols-2 xl:grid-cols-4">
          <div>
            <dt className="text-[13px] text-muted">Revenue generated</dt>
            <dd className="mt-1 text-xl font-semibold text-espresso">{current ? formatPeso(current.gross_revenue) : "—"}</dd>
            <dd className="mt-1 text-xs leading-snug text-faint">Sales dated {periodLabel}.</dd>
          </div>
          <div>
            <dt className="text-[13px] text-muted">Payments collected</dt>
            <dd className="mt-1 text-xl font-semibold text-espresso">{current ? formatPeso(current.collected) : "—"}</dd>
            <dd className="mt-1 text-xs leading-snug text-faint">
              Money received {periodLabel}, for sales of any date and for reservation deposits.
            </dd>
          </div>
          <div>
            <dt className="text-[13px] text-muted">Sold in this period, not yet paid</dt>
            <dd className="mt-1 text-xl font-semibold text-espresso">{current ? formatPeso(current.outstanding) : "—"}</dd>
            <dd className="mt-1 text-xs leading-snug text-faint">Counted in revenue, not yet in collections.</dd>
          </div>
          <div>
            <dt className="text-[13px] text-muted">Deposits held on reservations</dt>
            <dd className="mt-1 text-xl font-semibold text-espresso">{deposits ? formatPeso(deposits.total) : "—"}</dd>
            <dd className="mt-1 text-xs leading-snug text-faint">
              {deposits
                ? `As of now, on ${plural(deposits.count, "reservation")} not yet converted to a sale. Counted in collections when received; it becomes revenue when the reservation is converted.`
                : "Received on reservations not yet converted to a sale."}
            </dd>
          </div>
        </dl>
      </Card>

      <Card className="mb-4">
        <CardHeader
          title="From gross revenue to estimated net profit"
          description={`${periodLabel}, beside ${formatDateRange(previous.from, previous.to)}. ${definitions.netProfit}`}
        />
        <div className={cn("pb-2 pt-3 transition-opacity", summary.isPlaceholderData && "opacity-60")}>
          {summary.isPending ? (
            <LoadingBlock />
          ) : summary.isError ? (
            <ErrorState error={summary.error} onRetry={() => void summary.refetch()} />
          ) : (
            <Table>
              <THead>
                <tr>
                  <TH className="pl-5">Line</TH>
                  <TH numeric>This period</TH>
                  <TH numeric>Previous period</TH>
                  <TH numeric className="pr-5">
                    Change
                  </TH>
                </tr>
              </THead>
              <tbody>
                {statement.map((line) => {
                  const strong = line.kind === "subtotal" || line.kind === "result";
                  return (
                    <TR
                      key={line.key}
                      className={cn(
                        line.kind === "result" && "border-t-2 border-t-line-strong bg-ivory/70",
                        line.kind === "note" && "text-muted",
                      )}
                    >
                      <TD
                        className={cn(
                          "py-2.5 pl-5",
                          strong ? "font-semibold" : "pl-9",
                          line.kind === "note" && "text-[13px] italic text-muted",
                        )}
                      >
                        {line.label}
                      </TD>
                      <TD numeric className={cn("py-2.5", strong && "font-semibold", line.kind === "note" && "text-muted")}>
                        {amount(line, line.current)}
                      </TD>
                      <TD numeric className={cn("py-2.5 text-muted", strong && "font-medium")}>
                        {line.previous === null ? "—" : amount(line, line.previous)}
                      </TD>
                      <TD numeric className="py-2.5 pr-5 text-[13px]">
                        {line.kind === "note" ? (
                          <span className="text-faint">—</span>
                        ) : (
                          <Change current={line.current} previous={line.previous} upIsBad={line.upIsBad} />
                        )}
                      </TD>
                    </TR>
                  );
                })}
              </tbody>
            </Table>
          )}
        </div>
      </Card>

      <div className="mb-4 grid gap-4 lg:grid-cols-3">
        <ChartCard
          className="lg:col-span-2"
          title="Revenue, collections and expenses over time"
          description={`By ${bucketNoun[bucket].toLowerCase()}, ${periodLabel}. Revenue is counted on the sale date, collections on the date received, expenses on the expense date.`}
          summary={`Gross revenue ${formatPeso(totals.revenue)}, collected ${formatPeso(totals.collected)} and expenses ${formatPeso(totals.expenses)} over ${periodLabel}, by ${bucketNoun[bucket].toLowerCase()}.`}
          legend={measureLegend}
          loading={series.isPending}
          error={series.isError ? series.error : undefined}
          onRetry={() => void series.refetch()}
          empty={totals.revenue === 0 && totals.collected === 0 && totals.expenses === 0}
          emptyTitle="Nothing recorded in this period"
          emptyDescription="No sales, payments or expenses are dated in this period."
          stale={series.isPlaceholderData}
          table={{
            caption: `Revenue, collections and expenses by ${bucketNoun[bucket].toLowerCase()}`,
            columns: [
              { header: bucketNoun[bucket] },
              { header: "Gross revenue", numeric: true },
              { header: "Collected", numeric: true },
              { header: "Expenses", numeric: true },
            ],
            rows: points.map((p) => [
              bucketLabel(p.bucket, bucket),
              formatPeso(p.revenue),
              formatPeso(p.collected),
              formatPeso(p.expenses),
            ]),
            footer: ["Total", formatPeso(totals.revenue), formatPeso(totals.collected), formatPeso(totals.expenses)],
          }}
        >
          <TimeSeriesChart data={rows} series={measureSeries} variant="line" formatX={bucketFormatter(bucket)} height={290} />
        </ChartCard>

        <ChartCard
          title="Expenses by category"
          description={periodLabel}
          summary={`Operating expenses by category, ${formatPeso(expenseTotal)} in total.`}
          loading={expenseNow.isPending}
          error={expenseNow.isError ? expenseNow.error : undefined}
          onRetry={() => void expenseNow.refetch()}
          empty={expenseTotal === 0}
          emptyTitle="No expenses recorded in this period"
          emptyAction={
            <Button asChild variant="outline" size="sm">
              <Link to="/admin/expenses">Go to expenses</Link>
            </Button>
          }
          stale={expenseNow.isPlaceholderData}
          asImage={false}
          table={{
            caption: "Expenses by category",
            columns: [{ header: "Category" }, { header: "Entries", numeric: true }, { header: "Amount", numeric: true }],
            rows: (expenseNow.data ?? []).map((e) => [
              expenseCategoryLabels[e.category] ?? e.category,
              formatNumber(e.expense_count),
              formatPeso(e.amount),
            ]),
            footer: [
              "Total",
              formatNumber((expenseNow.data ?? []).reduce((sum, e) => sum + e.expense_count, 0)),
              formatPeso(expenseTotal),
            ],
          }}
        >
          <RankedBars
            items={expenseRows.map((e) => ({
              key: e.category,
              label: expenseCategoryLabels[e.category] ?? e.category,
              value: e.amount,
              detail: `${plural(e.expense_count, "entry", "entries")}`,
            }))}
            color={measureColors.expenses}
            showShare
            valueNoun="spent"
          />
        </ChartCard>
      </div>

      <Card id="receivables" className="scroll-mt-20">
        <CardHeader
          title="Receivables"
          description="Every transaction with a balance still due, oldest first. This list is as of now and is not limited to the period selected above."
          action={
            receivables.data && open.length > 0 ? (
              <span className="text-[13px] text-muted">
                {formatNumber(receivables.data.total)} open · <span className="font-medium text-charcoal">{formatPeso(openTotals.balance)}</span> due
              </span>
            ) : null
          }
        />
        <div className="pt-3">
          {receivables.isPending ? (
            <LoadingBlock />
          ) : receivables.isError ? (
            <ErrorState error={receivables.error} onRetry={() => void receivables.refetch()} />
          ) : open.length === 0 ? (
            <EmptyState title="Nothing is owed" description="No transaction has an unpaid balance." className="py-10" />
          ) : (
            <>
              <Table>
                <THead>
                  <tr>
                    <TH className="pl-5">Transaction</TH>
                    <TH>Sale date</TH>
                    <TH numeric>Age</TH>
                    <TH>Customer</TH>
                    <TH>Status</TH>
                    <TH numeric>Total</TH>
                    <TH numeric>Paid</TH>
                    <TH numeric className="pr-5">
                      Balance due
                    </TH>
                  </tr>
                </THead>
                <tbody>
                  {pageRows.map((sale) => {
                    const age = Math.max(0, diffInDays(sale.sale_date, today));
                    return (
                      <TR key={sale.id}>
                        <TD className="whitespace-nowrap pl-5">
                          <span className="flex flex-col items-start gap-1">
                            <Link to={`/admin/sales/${sale.id}`} className="tnum font-medium text-charcoal underline-offset-2 hover:underline">
                              {sale.reference}
                            </Link>
                            {sale.is_sample ? <SampleBadge /> : null}
                          </span>
                        </TD>
                        <TD className="tnum whitespace-nowrap">{formatDate(sale.sale_date)}</TD>
                        <TD numeric>
                          {plural(age, "day")}
                        </TD>
                        <TD className="whitespace-nowrap">{sale.customer?.full_name ?? <span className="text-muted">Walk-in</span>}</TD>
                        <TD>
                          <PaymentStatusBadge status={sale.payment_status} />
                        </TD>
                        <TD numeric>{formatPeso(sale.total)}</TD>
                        <TD numeric>{formatPeso(sale.amount_paid)}</TD>
                        <TD numeric className="pr-5 font-medium">
                          {formatPeso(sale.balance_due)}
                        </TD>
                      </TR>
                    );
                  })}
                </tbody>
                <TFoot>
                  <tr>
                    <TD className="pl-5" colSpan={5}>
                      Total for all {plural(open.length, "open transaction")}
                    </TD>
                    <TD numeric>{formatPeso(openTotals.total)}</TD>
                    <TD numeric>{formatPeso(openTotals.paid)}</TD>
                    <TD numeric className="pr-5">
                      {formatPeso(openTotals.balance)}
                    </TD>
                  </tr>
                </TFoot>
              </Table>
              {receivables.data?.truncated ? (
                <p className="px-5 pt-3 text-xs text-warning">
                  Only the oldest {formatNumber(open.length)} of {formatNumber(receivables.data.total)} open transactions are
                  listed, so this total is lower than the full amount outstanding.
                </p>
              ) : null}
              <Pagination page={page} pageSize={PAGE_SIZE} total={open.length} onPageChange={setPage} noun="open transactions" />
            </>
          )}
        </div>
      </Card>
    </>
  );
}
