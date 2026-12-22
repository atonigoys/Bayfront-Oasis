import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { Link, useNavigate } from "react-router";
import { FilterBar } from "@/components/admin/PageHeader";
import { BookingStatusBadge } from "@/components/admin/StatusBadges";
import { Button } from "@/components/ui/button";
import { Card, EmptyState, ErrorState, SampleBadge, Table, TableSkeleton, TD, TFoot, TH, THead, TR } from "@/components/ui/display";
import { Input, Select } from "@/components/ui/input";
import { reservationTypeLabels } from "@/lib/constants";
import { addDays, formatDate, formatTimeRange, isISODate, relativeDay, todayInManila } from "@/lib/dates";
import { formatPeso } from "@/lib/money";
import { cn, plural } from "@/lib/utils";
import type { ReservationType } from "@/types/domain";
import { useBookingsBetween } from "./api";
import { bookingKind, depositState, tally } from "./helpers";
import { reservationPath, type UpdateParams } from "./params";

interface DayViewProps {
  date: string;
  type: ReservationType | null;
  update: UpdateParams;
  /** Opens the new-reservation form on this date. */
  onNew: () => void;
}

const depositTone = {
  due: "text-danger",
  partial: "text-warning",
  met: "text-success",
  none: "text-muted",
  converted: "text-muted",
} as const;

/** Everything booked for one date, in time order, with the day's totals. */
export function DayView({ date, type, update, onNew }: DayViewProps) {
  const navigate = useNavigate();
  const today = todayInManila();
  const query = useBookingsBetween(date, date, type);
  const rows = query.data ?? [];
  const totals = tally(rows);
  const relative = relativeDay(date, today);
  const title = formatDate(date, "full");

  return (
    <section aria-label={`Reservations on ${title}`}>
      <FilterBar className="gap-y-3">
        <div className="flex items-center gap-1">
          <Button variant="outline" size="icon" onClick={() => update({ date: addDays(date, -1) })} aria-label="Previous day">
            <ChevronLeft aria-hidden />
          </Button>
          <Button variant="outline" size="icon" onClick={() => update({ date: addDays(date, 1) })} aria-label="Next day">
            <ChevronRight aria-hidden />
          </Button>
        </div>
        <Button variant="outline" onClick={() => update({ date: null })} disabled={date === today}>
          Today
        </Button>
        <Input
          type="date"
          value={date}
          onChange={(e) => (isISODate(e.target.value) ? update({ date: e.target.value }) : undefined)}
          aria-label="Go to date"
          className="w-40"
        />
        <span className="block w-36">
          <Select value={type ?? ""} onChange={(e) => update({ type: e.target.value || null })} aria-label="Reservation type">
            <option value="">All types</option>
            {(Object.keys(reservationTypeLabels) as ReservationType[]).map((t) => (
              <option key={t} value={t}>
                {reservationTypeLabels[t]}
              </option>
            ))}
          </Select>
        </span>
      </FilterBar>

      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h2 className="text-lg font-semibold text-espresso" aria-live="polite">
          {title}
          {relative !== formatDate(date) ? <span className="ml-2 text-sm font-normal text-muted">{relative}</span> : null}
        </h2>
        {query.isSuccess ? (
          <p className="text-sm text-muted">
            <span className="font-medium text-charcoal">{plural(totals.reservations, "reservation")}</span> ·{" "}
            <span className="font-medium text-charcoal">{plural(totals.guests, "guest")}</span>
            {totals.cancelled > 0 ? <> · {totals.cancelled.toLocaleString("en-PH")} cancelled, not counted</> : null}
          </p>
        ) : null}
      </div>

      <Card className={cn("overflow-hidden transition-opacity", query.isPlaceholderData && "opacity-60")}>
        {query.isPending ? (
          <TableSkeleton rows={5} columns={6} />
        ) : query.isError ? (
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        ) : rows.length === 0 ? (
          <EmptyState
            title="Nothing booked on this day"
            description={type ? `No ${reservationTypeLabels[type].toLowerCase()} reservations are booked for this date.` : "No reservations are booked for this date yet."}
            action={
              <Button onClick={onNew}>
                <Plus aria-hidden />
                New reservation
              </Button>
            }
          />
        ) : (
          <Table>
            <THead>
              <tr>
                <TH>Time</TH>
                <TH>Guest</TH>
                <TH numeric>Guests</TH>
                <TH>Type</TH>
                <TH>Status</TH>
                <TH>Deposit</TH>
                <TH numeric>Quoted total</TH>
              </tr>
            </THead>
            <tbody>
              {rows.map((row) => {
                const cancelled = row.status === "cancelled";
                const deposit = depositState(row);
                return (
                  <TR key={row.id} interactive onClick={() => navigate(reservationPath(row.id))} className={cn(cancelled && "text-faint")}>
                    <TD className="tnum whitespace-nowrap">{formatTimeRange(row.start_time, row.end_time)}</TD>
                    <TD>
                      <Link
                        to={reservationPath(row.id)}
                        onClick={(e) => e.stopPropagation()}
                        className={cn("font-medium hover:underline", cancelled ? "text-faint line-through" : "text-charcoal")}
                      >
                        {row.contact_name}
                      </Link>
                      {row.is_sample ? <SampleBadge className="ml-2" /> : null}
                      <span className="tnum mt-0.5 block text-xs text-muted">
                        {row.reference} · {row.contact_phone}
                      </span>
                    </TD>
                    <TD numeric>{row.guest_count.toLocaleString("en-PH")}</TD>
                    <TD>{bookingKind(row)}</TD>
                    <TD>
                      <BookingStatusBadge status={row.status} />
                    </TD>
                    <TD>
                      {row.sale ? (
                        <Link
                          to={`/admin/sales/${row.sale.id}`}
                          onClick={(e) => e.stopPropagation()}
                          className="text-[13px] text-gold-deep hover:underline"
                        >
                          Transaction {row.sale.reference}
                        </Link>
                      ) : (
                        <span className={cn("text-[13px]", depositTone[deposit.kind])}>{deposit.label}</span>
                      )}
                    </TD>
                    <TD numeric>{formatPeso(row.quoted_total)}</TD>
                  </TR>
                );
              })}
            </tbody>
            <TFoot>
              <tr>
                <TD colSpan={2}>Total for the day{totals.cancelled > 0 ? ", cancelled excluded" : ""}</TD>
                <TD numeric>{totals.guests.toLocaleString("en-PH")}</TD>
                <TD colSpan={4} className="text-muted">
                  {plural(totals.reservations, "reservation")}
                </TD>
              </tr>
            </TFoot>
          </Table>
        )}
      </Card>
    </section>
  );
}
