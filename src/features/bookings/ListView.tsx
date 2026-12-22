import { Plus } from "lucide-react";
import * as React from "react";
import { Link, useNavigate } from "react-router";
import { FilterBar } from "@/components/admin/PageHeader";
import { BookingStatusBadge } from "@/components/admin/StatusBadges";
import { Button } from "@/components/ui/button";
import { Card, EmptyState, ErrorState, Pagination, SampleBadge, Table, TableSkeleton, TD, TH, THead, TR } from "@/components/ui/display";
import { Input, SearchInput, Select } from "@/components/ui/input";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { bookingStatuses, bookingStatusLabels, PAGE_SIZE, reservationTypeLabels } from "@/lib/constants";
import { formatDate, formatDateRange, formatTimeRange, isISODate, todayInManila } from "@/lib/dates";
import { formatPeso } from "@/lib/money";
import { cn } from "@/lib/utils";
import type { ReservationType } from "@/types/domain";
import { useBookingList } from "./api";
import { bookingKind } from "./helpers";
import {
  parseStatus,
  parseType,
  parseWhen,
  reservationPath,
  resolveWhen,
  type UpdateParams,
  type WhenFilter,
  whenOptions,
} from "./params";

interface ListViewProps {
  params: URLSearchParams;
  update: UpdateParams;
  onNew: () => void;
}

/** Every reservation as a searchable, filterable ledger. */
export function ListView({ params, update, onNew }: ListViewProps) {
  const navigate = useNavigate();
  const today = todayInManila();

  const q = params.get("q") ?? "";
  const status = parseStatus(params.get("status"));
  const type = parseType(params.get("type"));
  const when = parseWhen(params);
  const dates = resolveWhen(when, params, today);
  const page = Math.max(0, (Number(params.get("page")) || 1) - 1);

  // The box updates as you type; the URL (and the query) follow once typing pauses.
  const [search, setSearch] = React.useState(q);
  const debounced = useDebouncedValue(search, 300);
  React.useEffect(() => {
    setSearch(q);
  }, [q]);
  React.useEffect(() => {
    if (debounced.trim() !== q) update({ q: debounced.trim() || null, page: null, when });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debounced]);

  const customInvalid = when === "custom" && Boolean(dates.from && dates.to && dates.from > dates.to);

  const query = useBookingList({
    q,
    status,
    type,
    from: customInvalid ? null : dates.from,
    to: customInvalid ? null : dates.to,
    ascending: dates.ascending,
    page,
  });

  const rows = query.data?.rows ?? [];
  const total = query.data?.total ?? 0;
  const filtered = Boolean(q || status || type || when !== "all");
  const scope =
    when === "custom"
      ? dates.from || dates.to
        ? formatDateRange(dates.from, dates.to)
        : "All dates"
      : (whenOptions.find((option) => option.value === when)?.label ?? "");

  // Changing one filter keeps the date scope fixed, even where it was only implied by the link.
  const setFilter = (changes: Record<string, string | null>) => update({ when, page: null, ...changes });

  return (
    <section aria-label="Reservation list">
      <FilterBar>
        <SearchInput
          value={search}
          onValueChange={setSearch}
          placeholder="Name, phone or reference"
          aria-label="Search reservations"
          className="w-full sm:w-72"
        />
        <span className="block w-40">
          <Select value={status ?? ""} onChange={(e) => setFilter({ status: e.target.value || null })} aria-label="Status">
            <option value="">All statuses</option>
            {bookingStatuses.map((s) => (
              <option key={s} value={s}>
                {bookingStatusLabels[s]}
              </option>
            ))}
          </Select>
        </span>
        <span className="block w-36">
          <Select value={type ?? ""} onChange={(e) => setFilter({ type: e.target.value || null })} aria-label="Reservation type">
            <option value="">All types</option>
            {(Object.keys(reservationTypeLabels) as ReservationType[]).map((t) => (
              <option key={t} value={t}>
                {reservationTypeLabels[t]}
              </option>
            ))}
          </Select>
        </span>
        <span className="block w-40">
          <Select
            value={when}
            onChange={(e) => {
              const next = e.target.value as WhenFilter;
              update({ when: next, page: null, ...(next === "custom" ? {} : { from: null, to: null }) });
            }}
            aria-label="Dates"
          >
            {whenOptions.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </Select>
        </span>
        {when === "custom" ? (
          <span className="flex items-center gap-2 text-[13px] text-muted">
            <Input
              type="date"
              value={params.get("from") ?? ""}
              max={isISODate(params.get("to")) ? (params.get("to") as string) : undefined}
              onChange={(e) => setFilter({ from: e.target.value || null })}
              aria-label="From date"
              className="w-40"
            />
            to
            <Input
              type="date"
              value={params.get("to") ?? ""}
              min={isISODate(params.get("from")) ? (params.get("from") as string) : undefined}
              onChange={(e) => setFilter({ to: e.target.value || null })}
              aria-label="To date"
              className="w-40"
            />
          </span>
        ) : null}
      </FilterBar>

      {customInvalid ? (
        <p role="alert" className="mb-3 text-[13px] text-danger">
          The start date is after the end date, so the date range is being ignored.
        </p>
      ) : null}

      <Card className={cn("overflow-hidden transition-opacity", query.isPlaceholderData && "opacity-60")}>
        {query.isPending ? (
          <TableSkeleton rows={8} columns={7} />
        ) : query.isError ? (
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        ) : rows.length === 0 ? (
          when === "upcoming" && !q && !status && !type ? (
            <EmptyState
              title="No upcoming reservations"
              description="Nothing is booked from today onwards. Earlier reservations are under Past or All dates."
              action={
                <>
                  <Button onClick={onNew}>
                    <Plus aria-hidden />
                    New reservation
                  </Button>
                  <Button variant="outline" onClick={() => update({ when: "all", page: null })}>
                    Show all dates
                  </Button>
                </>
              }
            />
          ) : filtered ? (
            <EmptyState
              title="No reservations match"
              description={`Nothing fits these filters (${scope.toLowerCase()}${status ? `, ${bookingStatusLabels[status].toLowerCase()}` : ""}${q ? `, "${q}"` : ""}).`}
              action={
                <Button
                  variant="outline"
                  onClick={() => {
                    setSearch("");
                    update({ q: null, status: null, type: null, when: "all", from: null, to: null, page: null });
                  }}
                >
                  Show all reservations
                </Button>
              }
            />
          ) : (
            <EmptyState
              title="No reservations yet"
              description="Reservations booked by staff and requests sent from the website are listed here."
              action={
                <Button onClick={onNew}>
                  <Plus aria-hidden />
                  New reservation
                </Button>
              }
            />
          )
        ) : (
          <>
            <Table>
              <THead>
                <tr>
                  <TH>Reference</TH>
                  <TH>Date and time</TH>
                  <TH>Guest</TH>
                  <TH numeric>Guests</TH>
                  <TH>Type</TH>
                  <TH>Status</TH>
                  <TH numeric>Quoted total</TH>
                  <TH numeric>Received</TH>
                </tr>
              </THead>
              <tbody>
                {rows.map((row) => (
                  <TR key={row.id} interactive onClick={() => navigate(reservationPath(row.id))}>
                    <TD className="whitespace-nowrap">
                      <Link
                        to={reservationPath(row.id)}
                        onClick={(e) => e.stopPropagation()}
                        className="tnum font-medium text-charcoal hover:underline"
                      >
                        {row.reference}
                      </Link>
                      {row.is_sample ? <SampleBadge className="ml-2" /> : null}
                    </TD>
                    <TD className="whitespace-nowrap">
                      <span className="tnum block">{formatDate(row.event_date, "weekday")}, {row.event_date.slice(0, 4)}</span>
                      <span className="tnum block text-xs text-muted">{formatTimeRange(row.start_time, row.end_time)}</span>
                    </TD>
                    <TD>
                      <span className="block font-medium text-charcoal">{row.contact_name}</span>
                      <span className="tnum block text-xs text-muted">{row.contact_phone}</span>
                    </TD>
                    <TD numeric>{row.guest_count.toLocaleString("en-PH")}</TD>
                    <TD>{bookingKind(row)}</TD>
                    <TD>
                      <BookingStatusBadge status={row.status} />
                    </TD>
                    <TD numeric>{formatPeso(row.quoted_total)}</TD>
                    <TD numeric className={cn(Number(row.amount_paid) === 0 && "text-faint")}>
                      {formatPeso(row.amount_paid)}
                    </TD>
                  </TR>
                ))}
              </tbody>
            </Table>
            <Pagination
              page={page}
              pageSize={PAGE_SIZE}
              total={total}
              noun="reservations"
              onPageChange={(next) => update({ when, page: next > 0 ? String(next + 1) : null })}
              className="border-t border-line"
            />
          </>
        )}
      </Card>
    </section>
  );
}
