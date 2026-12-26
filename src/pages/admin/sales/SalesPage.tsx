import { Plus, X } from "lucide-react";
import * as React from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { DateRangeFilter, useDateRangeParam } from "@/components/admin/DateRangeFilter";
import { FilterBar, PageHeader } from "@/components/admin/PageHeader";
import { SaleStatusBadge } from "@/components/admin/StatusBadges";
import { Button } from "@/components/ui/button";
import {
  Card,
  EmptyState,
  ErrorState,
  Pagination,
  SampleBadge,
  Skeleton,
  Table,
  TableSkeleton,
  TD,
  TH,
  THead,
  TR,
} from "@/components/ui/display";
import { Checkbox, SearchInput, Select } from "@/components/ui/input";
import { type SalesFilters, type SaleStatusFilter, useSalesPage, useSalesTotals } from "@/features/sales/api";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { NO_PRICE_LABEL, PAGE_SIZE, paymentStatusLabels, saleCategories, saleCategoryLabels } from "@/lib/constants";
import { formatDate, formatDateRange } from "@/lib/dates";
import { formatPeso } from "@/lib/money";
import { cn, plural } from "@/lib/utils";
import type { SaleCategory } from "@/types/domain";

const statusOptions: { value: SaleStatusFilter; label: string }[] = [
  { value: "open", label: "Open (unpaid or partially paid)" },
  { value: "unpaid", label: paymentStatusLabels.unpaid },
  { value: "partial", label: paymentStatusLabels.partial },
  { value: "paid", label: paymentStatusLabels.paid },
  { value: "refunded", label: paymentStatusLabels.refunded },
  { value: "no_price", label: NO_PRICE_LABEL },
];

function readCategory(value: string | null): SaleCategory | null {
  return saleCategories.includes(value as SaleCategory) ? (value as SaleCategory) : null;
}

function readStatus(value: string | null): SaleStatusFilter | null {
  return statusOptions.some((o) => o.value === value) ? (value as SaleStatusFilter) : null;
}

/**
 * Transaction history. Every filter lives in the URL:
 *   q, range | from + to (range=all lists every date), category, status, voided=1, page
 */
export default function SalesPage() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [selection, setSelection] = useDateRangeParam("thisMonth");

  const q = params.get("q") ?? "";
  const allDates = params.get("range") === "all";
  const category = readCategory(params.get("category"));
  const status = readStatus(params.get("status"));
  const includeVoided = params.get("voided") === "1";
  const page = Math.max(0, (Number.parseInt(params.get("page") ?? "1", 10) || 1) - 1);

  /** Changes filters in the URL. Any change other than the page returns to the first page. */
  const setParam = React.useCallback(
    (changes: Record<string, string | null>) => {
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (!("page" in changes)) next.delete("page");
          for (const [key, value] of Object.entries(changes)) {
            if (value === null || value === "") next.delete(key);
            else next.set(key, value);
          }
          return next;
        },
        { replace: true },
      );
    },
    [setParams],
  );

  // The search box types freely; the URL (and the query) follow once typing pauses.
  const [search, setSearch] = React.useState(q);
  const debouncedSearch = useDebouncedValue(search, 300);
  const lastWritten = React.useRef(q);
  React.useEffect(() => {
    const term = debouncedSearch.trim();
    if (term === lastWritten.current) return;
    lastWritten.current = term;
    setParam({ q: term });
  }, [debouncedSearch, setParam]);
  React.useEffect(() => {
    // The URL changed from outside the box (back button, "Clear filters", a link).
    if (q === lastWritten.current) return;
    lastWritten.current = q;
    setSearch(q);
  }, [q]);

  const filters = React.useMemo<SalesFilters>(
    () => ({ q, range: allDates ? null : selection.range, category, status, includeVoided }),
    [q, allDates, selection.range, category, status, includeVoided],
  );

  const list = useSalesPage(filters, page);
  const totals = useSalesTotals(filters);

  // A stale link or a shrinking list can leave the page number past the end.
  const outOfRange = Boolean(list.data?.outOfRange) && !list.isPlaceholderData;
  React.useEffect(() => {
    if (outOfRange && page > 0) setParam({ page: null });
  }, [outOfRange, page, setParam]);

  const rows = list.data?.rows ?? [];
  const count = list.data?.count ?? 0;
  const filtersActive =
    Boolean(q) || allDates || selection.preset !== "thisMonth" || Boolean(category) || Boolean(status) || includeVoided;
  const periodLabel = allDates ? "All dates" : formatDateRange(selection.range.from, selection.range.to);

  function clearFilters() {
    lastWritten.current = "";
    setSearch("");
    setParams(new URLSearchParams(), { replace: true });
  }

  return (
    <>
      <PageHeader
        title="Sales"
        description="Every transaction, what was billed and what has been collected."
        actions={
          <Button asChild>
            <Link to="/admin/sales/new">
              <Plus aria-hidden />
              New transaction
            </Link>
          </Button>
        }
      />

      <FilterBar>
        <SearchInput
          value={search}
          onValueChange={setSearch}
          placeholder="Reference or customer"
          aria-label="Search transactions by reference or customer"
          className="w-full sm:w-64"
        />
        {allDates ? (
          <Button
            variant="outline"
            onClick={() => setParam({ range: null, from: null, to: null })}
            aria-label="Showing all dates. Return to this month."
          >
            <span className="font-medium">All dates</span>
            <X className="text-muted" aria-hidden />
          </Button>
        ) : (
          <>
            <DateRangeFilter value={selection} onChange={setSelection} />
            <Button variant="ghost" onClick={() => setParam({ range: "all", from: null, to: null })}>
              All dates
            </Button>
          </>
        )}
        <div className="w-full sm:w-44">
          <Select
            aria-label="Category"
            value={category ?? ""}
            onChange={(e) => setParam({ category: e.target.value || null })}
          >
            <option value="">All categories</option>
            {saleCategories.map((c) => (
              <option key={c} value={c}>
                {saleCategoryLabels[c]}
              </option>
            ))}
          </Select>
        </div>
        <div className="w-full sm:w-60">
          <Select aria-label="Payment status" value={status ?? ""} onChange={(e) => setParam({ status: e.target.value || null })}>
            <option value="">Any payment status</option>
            {statusOptions.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </Select>
        </div>
        <label className="flex h-10 items-center gap-2 px-1 text-sm text-charcoal">
          <Checkbox checked={includeVoided} onChange={(e) => setParam({ voided: e.target.checked ? "1" : null })} />
          Include voided
        </label>
        {filtersActive ? (
          <Button variant="link" size="sm" onClick={clearFilters}>
            Clear filters
          </Button>
        ) : null}
      </FilterBar>

      <TotalsStrip
        periodLabel={periodLabel}
        totals={totals.data}
        loading={totals.isPending}
        stale={totals.isPlaceholderData || (totals.isFetching && !totals.isPending)}
        error={totals.isError ? totals.error : null}
        onRetry={() => void totals.refetch()}
      />

      <Card className="mt-4">
        {list.isPending ? (
          <TableSkeleton rows={8} columns={7} />
        ) : list.isError ? (
          <ErrorState error={list.error} onRetry={() => void list.refetch()} title="The transactions could not be loaded" />
        ) : rows.length === 0 ? (
          filtersActive ? (
            <EmptyState
              title="No transactions match these filters"
              description="Try a wider date range, or clear the filters to return to this month."
              action={
                <Button variant="outline" onClick={clearFilters}>
                  Clear filters
                </Button>
              }
            />
          ) : (
            <EmptyState
              title="No transactions this month"
              description="Transactions appear here as soon as they are recorded. Earlier months are under All dates."
              action={
                <>
                  <Button asChild>
                    <Link to="/admin/sales/new">
                      <Plus aria-hidden />
                      New transaction
                    </Link>
                  </Button>
                  <Button variant="outline" onClick={() => setParam({ range: "all", from: null, to: null })}>
                    All dates
                  </Button>
                </>
              }
            />
          )
        ) : (
          <div className={cn("transition-opacity", list.isPlaceholderData && "opacity-60")} aria-busy={list.isPlaceholderData || undefined}>
            <Table className="min-w-[56rem]">
              <THead>
                <tr>
                  <TH>Reference</TH>
                  <TH>Date</TH>
                  <TH>Customer</TH>
                  <TH>Category</TH>
                  <TH numeric>Total</TH>
                  <TH numeric>Collected</TH>
                  <TH numeric>Balance</TH>
                  <TH>Status</TH>
                </tr>
              </THead>
              <tbody>
                {rows.map((sale) => {
                  const voided = Boolean(sale.voided_at);
                  return (
                    <TR
                      key={sale.id}
                      interactive
                      onClick={(e) => {
                        // Leave real links and modified clicks to the browser.
                        if ((e.target as HTMLElement).closest("a")) return;
                        navigate(`/admin/sales/${sale.id}`);
                      }}
                    >
                      <TD className="whitespace-nowrap">
                        <Link
                          to={`/admin/sales/${sale.id}`}
                          className={cn(
                            "tnum font-medium underline-offset-4 hover:underline",
                            voided ? "text-muted line-through" : "text-espresso",
                          )}
                        >
                          {sale.reference}
                        </Link>
                        {sale.is_sample ? <SampleBadge className="ml-2 align-middle" /> : null}
                      </TD>
                      <TD className="tnum whitespace-nowrap text-muted">{formatDate(sale.sale_date)}</TD>
                      <TD className="max-w-[16rem]">
                        {sale.customer ? (
                          <>
                            <span className="block truncate font-medium text-charcoal">{sale.customer.full_name}</span>
                            {sale.customer.phone ? (
                              <span className="tnum block truncate text-xs text-muted">{sale.customer.phone}</span>
                            ) : null}
                          </>
                        ) : (
                          <span className="text-muted">Walk-in</span>
                        )}
                      </TD>
                      <TD className="text-muted">{saleCategoryLabels[sale.category]}</TD>
                      <TD numeric className={cn("font-medium", voided && "text-faint line-through")}>
                        {formatPeso(sale.total)}
                      </TD>
                      <TD numeric className={cn(voided && "text-faint")}>
                        {formatPeso(sale.amount_paid)}
                        {sale.amount_refunded > 0 ? (
                          <span className="block text-xs text-muted">−{formatPeso(sale.amount_refunded)} refunded</span>
                        ) : null}
                      </TD>
                      <TD numeric className={cn(sale.balance_due > 0 ? "font-medium text-charcoal" : "text-muted")}>
                        {voided ? <span className="text-faint">—</span> : formatPeso(sale.balance_due)}
                      </TD>
                      <TD>
                        <SaleStatusBadge sale={sale} />
                      </TD>
                    </TR>
                  );
                })}
              </tbody>
            </Table>
            <Pagination
              page={page}
              pageSize={PAGE_SIZE}
              total={count}
              onPageChange={(next) => setParam({ page: next > 0 ? String(next + 1) : null })}
              noun="transactions"
              className="border-t border-line"
            />
          </div>
        )}
      </Card>
    </>
  );
}

function TotalsStrip({
  periodLabel,
  totals,
  loading,
  stale,
  error,
  onRetry,
}: {
  periodLabel: string;
  totals: ReturnType<typeof useSalesTotals>["data"];
  loading: boolean;
  stale: boolean;
  error: unknown;
  onRetry: () => void;
}) {
  if (error) {
    return (
      <Card>
        <ErrorState error={error} onRetry={onRetry} title="The totals could not be worked out" className="py-6" />
      </Card>
    );
  }

  const figures: { label: string; value: string; note?: string }[] = totals
    ? [
        {
          label: "Transactions",
          value: totals.count.toLocaleString("en-PH"),
          note: totals.voidedCount > 0 ? `plus ${plural(totals.voidedCount, "voided transaction")}, not counted` : undefined,
        },
        { label: "Total sales", value: formatPeso(totals.total), note: "Billed, after discounts" },
        {
          label: "Collected",
          value: formatPeso(totals.collected),
          note: totals.refunded > 0 ? `${formatPeso(totals.refunded)} of it was later refunded` : "Payments received",
        },
        { label: "Balance due", value: formatPeso(totals.balance), note: "Still to be collected" },
      ]
    : [];

  return (
    <Card className={cn("transition-opacity", stale && "opacity-60")} aria-busy={stale || undefined}>
      <p className="px-5 pt-4 text-[13px] text-muted">
        Totals for every transaction matching the filters · <span className="text-charcoal">{periodLabel}</span>
      </p>
      <dl className="grid grid-cols-2 gap-x-6 gap-y-4 px-5 pb-5 pt-3 lg:grid-cols-4">
        {loading
          ? ["Transactions", "Total sales", "Collected", "Balance due"].map((label) => (
              <div key={label}>
                <dt className="text-[13px] text-muted">{label}</dt>
                <dd className="mt-1">
                  <Skeleton className="h-7 w-28" />
                </dd>
              </div>
            ))
          : figures.map((figure) => (
              <div key={figure.label} className="min-w-0">
                <dt className="text-[13px] text-muted">{figure.label}</dt>
                <dd className="mt-0.5 text-xl font-semibold leading-tight text-espresso sm:text-2xl">{figure.value}</dd>
                {figure.note ? <dd className="mt-1 text-xs leading-snug text-faint">{figure.note}</dd> : null}
              </div>
            ))}
      </dl>
      {totals?.incomplete ? (
        <p className="border-t border-line px-5 py-2.5 text-[13px] text-warning">
          This selection is too large to total in full. Narrow the date range for exact figures.
        </p>
      ) : null}
    </Card>
  );
}
