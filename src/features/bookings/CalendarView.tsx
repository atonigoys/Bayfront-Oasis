import { ChevronLeft, ChevronRight } from "lucide-react";
import * as React from "react";
import { Link } from "react-router";
import { FilterBar } from "@/components/admin/PageHeader";
import { BookingStatusBadge } from "@/components/admin/StatusBadges";
import { Button } from "@/components/ui/button";
import { Card, EmptyState, ErrorState, LoadingBlock } from "@/components/ui/display";
import { Input, Select } from "@/components/ui/input";
import { bookingStatusLabels, reservationTypeLabels } from "@/lib/constants";
import { addMonths, endOfMonth, formatDate, formatTime, isISODate, monthGrid, startOfMonth, todayInManila } from "@/lib/dates";
import { cn, plural } from "@/lib/utils";
import type { ReservationType } from "@/types/domain";
import { BOOKING_FETCH_LIMIT, type BookingRow, useBookingsBetween } from "./api";
import { bookingKind, tally } from "./helpers";
import { dayViewPath, reservationPath, shortTime, type UpdateParams } from "./params";
import { StatusLegend, StatusMark } from "./status";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const MAX_PER_CELL = 3;

interface CalendarViewProps {
  /** Any day of the month to show. */
  date: string;
  type: ReservationType | null;
  update: UpdateParams;
}

/** Active reservations first, in time order; cancelled ones last. */
function orderForDay(rows: BookingRow[]): BookingRow[] {
  return [...rows].sort((a, b) => {
    const cancelled = Number(a.status === "cancelled") - Number(b.status === "cancelled");
    return cancelled !== 0 ? cancelled : a.start_time.localeCompare(b.start_time);
  });
}

/** The month at a glance: one cell per day, Monday first. Below tablet width it becomes a day-by-day agenda. */
export function CalendarView({ date, type, update }: CalendarViewProps) {
  const today = todayInManila();
  const monthStart = startOfMonth(date);
  const monthEnd = endOfMonth(monthStart);

  const days = React.useMemo(() => {
    const grid = monthGrid(monthStart);
    // Drop a final week that lies wholly in the next month.
    return grid[35] > monthEnd ? grid.slice(0, 35) : grid;
  }, [monthStart, monthEnd]);

  const query = useBookingsBetween(days[0], days[days.length - 1], type);
  const rows = query.data ?? [];

  const byDay = React.useMemo(() => {
    const map = new Map<string, BookingRow[]>();
    for (const row of rows) {
      const list = map.get(row.event_date) ?? [];
      list.push(row);
      map.set(row.event_date, list);
    }
    for (const [key, list] of map) map.set(key, orderForDay(list));
    return map;
  }, [rows]);

  const inMonth = rows.filter((row) => row.event_date >= monthStart && row.event_date <= monthEnd);
  const totals = tally(inMonth);
  const agendaDays = days.filter((day) => day >= monthStart && day <= monthEnd && (byDay.get(day)?.length ?? 0) > 0);
  const monthLabel = formatDate(monthStart, "monthYear");

  return (
    <section aria-label={`Reservations in ${monthLabel}`}>
      <FilterBar className="gap-y-3">
        <div className="flex items-center gap-1">
          <Button variant="outline" size="icon" onClick={() => update({ date: addMonths(monthStart, -1) })} aria-label="Previous month">
            <ChevronLeft aria-hidden />
          </Button>
          <Button variant="outline" size="icon" onClick={() => update({ date: addMonths(monthStart, 1) })} aria-label="Next month">
            <ChevronRight aria-hidden />
          </Button>
        </div>
        <h2 className="min-w-40 text-lg font-semibold text-espresso" aria-live="polite">
          {monthLabel}
        </h2>
        <Button variant="outline" onClick={() => update({ date: null })} disabled={startOfMonth(today) === monthStart}>
          This month
        </Button>
        <Input
          type="date"
          value={date}
          onChange={(e) => (isISODate(e.target.value) ? update({ date: e.target.value }) : undefined)}
          aria-label="Go to the month of a date"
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

      {query.isPending ? (
        <Card>
          <LoadingBlock label="Loading the calendar" className="min-h-96" />
        </Card>
      ) : query.isError ? (
        <Card>
          <ErrorState error={query.error} onRetry={() => void query.refetch()} title="The calendar could not be loaded" />
        </Card>
      ) : (
        <div className={cn("transition-opacity", query.isPlaceholderData && "opacity-60")}>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
            <p className="text-sm text-muted">
              {totals.reservations === 0 && totals.cancelled === 0 ? (
                <>No reservations in {monthLabel}.</>
              ) : (
                <>
                  <span className="font-medium text-charcoal">{plural(totals.reservations, "reservation")}</span> ·{" "}
                  <span className="font-medium text-charcoal">{plural(totals.guests, "guest")}</span> in {monthLabel}
                  {totals.cancelled > 0 ? <> · {totals.cancelled.toLocaleString("en-PH")} cancelled, not counted</> : null}
                </>
              )}
            </p>
            <StatusLegend />
          </div>

          {rows.length >= BOOKING_FETCH_LIMIT ? (
            <p role="status" className="mb-3 rounded-sm border border-warning/25 bg-warning-wash px-3 py-2 text-[13px] text-warning">
              This month has more reservations than can be shown at once. Open a day, or use the list, to see every one.
            </p>
          ) : null}

          {/* Month grid: tablet and wider */}
          <Card className="hidden overflow-hidden md:block">
            <div className="grid grid-cols-7 border-b border-line-strong bg-ivory/70" aria-hidden>
              {WEEKDAYS.map((day) => (
                <div key={day} className="px-2.5 py-2 text-xs font-medium text-muted">
                  {day}
                </div>
              ))}
            </div>
            <ol className="grid grid-cols-7">
              {days.map((day, index) => {
                const entries = byDay.get(day) ?? [];
                const outside = day < monthStart || day > monthEnd;
                const isToday = day === today;
                const shown = entries.slice(0, MAX_PER_CELL);
                const hidden = entries.length - shown.length;
                const active = entries.filter((entry) => entry.status !== "cancelled").length;
                return (
                  <li
                    key={day}
                    className={cn(
                      "min-h-[7.25rem] min-w-0 border-b border-line p-1.5",
                      index % 7 !== 6 && "border-r",
                      index >= days.length - 7 && "border-b-0",
                      outside && "bg-ivory/60",
                    )}
                  >
                    <Link
                      to={dayViewPath(day, type)}
                      className={cn(
                        "tnum inline-flex h-6 min-w-6 items-center justify-center rounded-full px-1.5 text-[13px] transition-colors hover:bg-sand",
                        isToday ? "bg-espresso font-semibold text-ivory hover:bg-walnut" : outside ? "text-faint" : "font-medium text-charcoal",
                      )}
                      aria-label={`${formatDate(day, "full")}${isToday ? ", today" : ""}: ${
                        entries.length === 0 ? "no reservations" : plural(active, "reservation")
                      }. Open the day.`}
                    >
                      {Number(day.slice(8))}
                    </Link>
                    <ul className="mt-1 space-y-0.5">
                      {shown.map((entry) => (
                        <li key={entry.id}>
                          <Link
                            to={reservationPath(entry.id)}
                            title={`${formatTime(entry.start_time)} · ${entry.contact_name} · ${plural(entry.guest_count, "guest")} · ${bookingStatusLabels[entry.status]}`}
                            className={cn(
                              "flex items-center gap-1 rounded-xs px-1 py-0.5 text-xs leading-tight transition-colors hover:bg-sand",
                              entry.status === "cancelled" ? "text-faint line-through decoration-faint/60" : "text-charcoal",
                            )}
                          >
                            <StatusMark status={entry.status} />
                            <span className="tnum shrink-0 text-muted">{shortTime(entry.start_time)}</span>
                            <span className="min-w-0 flex-1 truncate font-medium">{entry.contact_name}</span>
                            <span className="tnum shrink-0 text-muted" aria-label={plural(entry.guest_count, "guest")}>
                              {entry.guest_count}
                            </span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                    {hidden > 0 ? (
                      <Link to={dayViewPath(day, type)} className="mt-0.5 block px-1 text-xs text-gold-deep hover:underline">
                        +{hidden} more
                      </Link>
                    ) : null}
                  </li>
                );
              })}
            </ol>
          </Card>

          {/* Agenda: phones */}
          <div className="md:hidden">
            {agendaDays.length === 0 ? (
              <Card>
                <EmptyState
                  title={`No reservations in ${monthLabel}`}
                  description="Reservations appear here by day as soon as they are booked."
                />
              </Card>
            ) : (
              <ol className="space-y-3">
                {agendaDays.map((day) => {
                  const entries = byDay.get(day) ?? [];
                  return (
                    <li key={day}>
                      <Card className="overflow-hidden">
                        <Link
                          to={dayViewPath(day, type)}
                          className="flex items-baseline justify-between gap-3 border-b border-line bg-ivory/70 px-4 py-2.5"
                        >
                          <span className="text-sm font-semibold text-espresso">
                            {formatDate(day, "weekday")}
                            {day === today ? <span className="ml-2 font-normal text-gold-deep">Today</span> : null}
                          </span>
                          <span className="text-xs text-muted">Open day</span>
                        </Link>
                        <ul className="divide-y divide-line">
                          {entries.map((entry) => (
                            <li key={entry.id}>
                              <Link to={reservationPath(entry.id)} className="flex items-start justify-between gap-3 px-4 py-3">
                                <span className="min-w-0">
                                  <span
                                    className={cn(
                                      "block truncate text-sm font-medium",
                                      entry.status === "cancelled" ? "text-faint line-through" : "text-charcoal",
                                    )}
                                  >
                                    {entry.contact_name}
                                  </span>
                                  <span className="tnum block text-xs text-muted">
                                    {formatTime(entry.start_time)} · {plural(entry.guest_count, "guest")} · {bookingKind(entry)}
                                  </span>
                                </span>
                                <BookingStatusBadge status={entry.status} className="shrink-0" />
                              </Link>
                            </li>
                          ))}
                        </ul>
                      </Card>
                    </li>
                  );
                })}
              </ol>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
