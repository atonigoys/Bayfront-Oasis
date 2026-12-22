import { Plus } from "lucide-react";
import * as React from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { FilterBar, PageHeader } from "@/components/admin/PageHeader";
import { Button } from "@/components/ui/button";
import {
  Badge,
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
import { SearchInput, Select } from "@/components/ui/input";
import { CustomerFormDialog } from "@/features/customers/CustomerFormDialog";
import {
  type CustomerFilter,
  customerFilterLabels,
  type CustomerSort,
  customerSortLabels,
  parseCustomerFilter,
  parseCustomerSort,
  useCustomerInsights,
  useCustomerSummaries,
} from "@/features/customers/summaries";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { PAGE_SIZE } from "@/lib/constants";
import { formatDateTime, timeAgo } from "@/lib/dates";
import { formatNumber, formatPercent, formatPeso } from "@/lib/money";
import { cn, plural } from "@/lib/utils";

const customerPath = (id: string) => `/admin/customers/${id}`;

/** A headline count that also filters the list below when chosen. */
function Figure({
  label,
  value,
  note,
  to,
  current,
  loading,
}: {
  label: string;
  value: string;
  note: string;
  to: string;
  current: boolean;
  loading: boolean;
}) {
  return (
    <Link
      to={to}
      replace
      aria-current={current ? "true" : undefined}
      className={cn("block px-5 py-4 transition-colors hover:bg-ivory/70", current && "bg-ivory/70")}
    >
      <span className="block text-[13px] text-muted">{label}</span>
      {loading ? (
        <Skeleton className="mt-2 h-7 w-16" />
      ) : (
        <span className="tnum mt-1 block text-2xl font-semibold leading-tight text-espresso">{value}</span>
      )}
      <span className="mt-1 block text-xs leading-snug text-faint">{note}</span>
    </Link>
  );
}

export default function CustomersPage() {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();

  const q = params.get("q") ?? "";
  const filter = parseCustomerFilter(params.get("filter"));
  const sort = parseCustomerSort(params.get("sort"));
  const page = Math.max(0, (Number(params.get("page")) || 1) - 1);
  const [formOpen, setFormOpen] = React.useState(false);

  const update = React.useCallback(
    (changes: Record<string, string | null>) => {
      setParams(
        (previous) => {
          const next = new URLSearchParams(previous);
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

  const [search, setSearch] = React.useState(q);
  const debounced = useDebouncedValue(search, 300);
  React.useEffect(() => {
    setSearch(q);
  }, [q]);
  React.useEffect(() => {
    if (debounced.trim() !== q) update({ q: debounced.trim() || null, page: null });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debounced]);

  const insights = useCustomerInsights();
  const list = useCustomerSummaries({ q, filter, sort, page });
  const rows = list.data?.rows ?? [];
  const total = list.data?.total ?? 0;
  const stats = insights.data;

  /** Links for the figures: keep the search and sort, change only the filter. */
  function filterLink(next: CustomerFilter): string {
    const query = new URLSearchParams(params);
    query.delete("page");
    if (next === "all") query.delete("filter");
    else query.set("filter", next);
    const text = query.toString();
    return text ? `/admin/customers?${text}` : "/admin/customers";
  }

  return (
    <>
      <PageHeader
        title="Customers"
        description="Everyone who has booked or bought, with their history, spending and any balance still owed."
        actions={
          <Button onClick={() => setFormOpen(true)}>
            <Plus aria-hidden />
            New customer
          </Button>
        }
      />

      <Card className="mb-5 overflow-hidden">
        {insights.isError ? (
          <ErrorState error={insights.error} onRetry={() => void insights.refetch()} title="Customer figures could not be loaded" className="py-8" />
        ) : (
          <div className="grid grid-cols-1 divide-y divide-line lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:divide-x lg:divide-y-0">
            <div className="grid grid-cols-1 divide-y divide-line sm:grid-cols-3 sm:divide-x sm:divide-y-0">
              <Figure
                label="Customers"
                value={formatNumber(stats?.total)}
                note="Profiles on record"
                to={filterLink("all")}
                current={filter === "all"}
                loading={insights.isPending}
              />
              <Figure
                label="Returning"
                value={formatNumber(stats?.returning)}
                note={
                  stats && stats.total > 0
                    ? `${formatPercent(stats.returning / stats.total, 0)} of customers, with two or more visits`
                    : "Two or more visits"
                }
                to={filterLink("returning")}
                current={filter === "returning"}
                loading={insights.isPending}
              />
              <Figure
                label="With a balance"
                value={formatNumber(stats?.withBalance)}
                note="Owe something on a transaction"
                to={filterLink("balance")}
                current={filter === "balance"}
                loading={insights.isPending}
              />
            </div>
            <div className="px-5 py-4">
              <h2 className="text-[13px] text-muted">Highest spending</h2>
              {insights.isPending ? (
                <div className="mt-3 space-y-2.5">
                  <Skeleton className="h-4 w-full" />
                  <Skeleton className="h-4 w-5/6" />
                  <Skeleton className="h-4 w-2/3" />
                </div>
              ) : !stats || stats.top.length === 0 ? (
                <p className="mt-2 text-sm leading-relaxed text-muted">
                  No spending recorded yet. Customers appear here once they have a sales transaction.
                </p>
              ) : (
                <ol className="mt-2 divide-y divide-line">
                  {stats.top.map((customer, index) => (
                    <li key={customer.id} className="flex items-baseline gap-3 py-1.5 text-sm">
                      <span className="tnum w-4 shrink-0 text-right text-xs text-faint">{index + 1}</span>
                      <Link to={customerPath(customer.id)} className="min-w-0 flex-1 truncate font-medium text-charcoal hover:underline">
                        {customer.full_name}
                      </Link>
                      {customer.is_sample ? <SampleBadge /> : null}
                      <span className="tnum shrink-0 text-xs text-muted">{plural(customer.sales_count, "transaction")}</span>
                      <span className="tnum shrink-0 font-medium text-charcoal">{formatPeso(customer.total_spent)}</span>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          </div>
        )}
      </Card>

      <FilterBar>
        <SearchInput
          value={search}
          onValueChange={setSearch}
          placeholder="Name, phone or email"
          aria-label="Search customers"
          className="w-full sm:w-72"
        />
        <span className="block w-64">
          <Select value={filter} onChange={(e) => update({ filter: e.target.value === "all" ? null : e.target.value, page: null })} aria-label="Show">
            {(Object.keys(customerFilterLabels) as CustomerFilter[]).map((value) => (
              <option key={value} value={value}>
                {customerFilterLabels[value]}
              </option>
            ))}
          </Select>
        </span>
        <span className="block w-56">
          <Select value={sort} onChange={(e) => update({ sort: e.target.value === "recent" ? null : e.target.value, page: null })} aria-label="Sort by">
            {(Object.keys(customerSortLabels) as CustomerSort[]).map((value) => (
              <option key={value} value={value}>
                Sort by {customerSortLabels[value].toLowerCase()}
              </option>
            ))}
          </Select>
        </span>
      </FilterBar>

      <Card className={cn("overflow-hidden transition-opacity", list.isPlaceholderData && "opacity-60")}>
        {list.isPending ? (
          <TableSkeleton rows={8} columns={6} />
        ) : list.isError ? (
          <ErrorState error={list.error} onRetry={() => void list.refetch()} />
        ) : rows.length === 0 ? (
          q || filter !== "all" ? (
            <EmptyState
              title="No customers match"
              description={
                q
                  ? `Nothing matches "${q}"${filter !== "all" ? ` among ${customerFilterLabels[filter].toLowerCase()}` : ""}.`
                  : filter === "returning"
                    ? "No customer has two or more visits yet."
                    : "No customer has an outstanding balance."
              }
              action={
                <Button
                  variant="outline"
                  onClick={() => {
                    setSearch("");
                    update({ q: null, filter: null, page: null });
                  }}
                >
                  Show all customers
                </Button>
              }
            />
          ) : (
            <EmptyState
              title="No customers yet"
              description="Customers are added when a reservation or sale is recorded for them, when a guest sends a request from the website, or by hand here."
              action={
                <Button onClick={() => setFormOpen(true)}>
                  <Plus aria-hidden />
                  New customer
                </Button>
              }
            />
          )
        ) : (
          <>
            <Table>
              <THead>
                <tr>
                  <TH>Name</TH>
                  <TH>Contact</TH>
                  <TH numeric>Bookings</TH>
                  <TH numeric>Transactions</TH>
                  <TH numeric>Total spending</TH>
                  <TH numeric>Outstanding</TH>
                  <TH>Last interaction</TH>
                </tr>
              </THead>
              <tbody>
                {rows.map((row) => {
                  const owes = Number(row.outstanding_balance) > 0;
                  return (
                    <TR key={row.id} interactive onClick={() => navigate(customerPath(row.id))}>
                      <TD>
                        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          <Link
                            to={customerPath(row.id)}
                            onClick={(e) => e.stopPropagation()}
                            className="font-medium text-charcoal hover:underline"
                          >
                            {row.full_name}
                          </Link>
                          {row.is_returning ? <Badge tone="gold">Returning</Badge> : null}
                          {row.is_sample ? <SampleBadge /> : null}
                        </span>
                      </TD>
                      <TD>
                        {row.phone || row.email ? (
                          <>
                            {row.phone ? <span className="tnum block">{row.phone}</span> : null}
                            {row.email ? <span className="block text-xs text-muted">{row.email}</span> : null}
                          </>
                        ) : (
                          <span className="text-faint">—</span>
                        )}
                      </TD>
                      <TD numeric className={cn(row.bookings_count === 0 && "text-faint")}>
                        {formatNumber(row.bookings_count)}
                      </TD>
                      <TD numeric className={cn(row.sales_count === 0 && "text-faint")}>
                        {formatNumber(row.sales_count)}
                      </TD>
                      <TD numeric className={cn(Number(row.total_spent) === 0 && "text-faint")}>
                        {formatPeso(row.total_spent)}
                      </TD>
                      <TD numeric className={cn(owes ? "font-medium" : "text-faint")}>
                        {formatPeso(row.outstanding_balance)}
                      </TD>
                      <TD className="whitespace-nowrap text-[13px] text-muted">
                        <time dateTime={row.last_interaction_at} title={formatDateTime(row.last_interaction_at)}>
                          {timeAgo(row.last_interaction_at)}
                        </time>
                      </TD>
                    </TR>
                  );
                })}
              </tbody>
            </Table>
            <Pagination
              page={page}
              pageSize={PAGE_SIZE}
              total={total}
              noun="customers"
              onPageChange={(next) => update({ page: next > 0 ? String(next + 1) : null })}
              className="border-t border-line"
            />
          </>
        )}
      </Card>

      <CustomerFormDialog open={formOpen} onOpenChange={setFormOpen} onSaved={(customer) => navigate(customerPath(customer.id))} />
    </>
  );
}
