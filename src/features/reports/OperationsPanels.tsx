import type { UseQueryResult } from "@tanstack/react-query";
import { TriangleAlert } from "lucide-react";
import * as React from "react";
import { Link } from "react-router";
import { BookingStatusBadge } from "@/components/admin/StatusBadges";
import { Card, CardHeader, ErrorState, SampleBadge, Skeleton } from "@/components/ui/display";
import { addDays, formatDate, formatTime, relativeDay, timeAgo } from "@/lib/dates";
import { formatPeso } from "@/lib/money";
import { cn, plural } from "@/lib/utils";
import {
  type BookingLite,
  type SaleReportRow,
  useActiveBookings,
  useOpenBalances,
  usePendingBookings,
} from "./api";

const seeAllClass = "text-[13px] text-gold-deep underline-offset-4 hover:underline";

function ListSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="space-y-3 px-5 pb-5 pt-4" aria-hidden>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-3">
          <Skeleton className="h-4 w-16" />
          <Skeleton className="h-4 flex-1" />
        </div>
      ))}
    </div>
  );
}

function PanelBody<T>({ query, children }: { query: UseQueryResult<T>; children: (data: T) => React.ReactNode }) {
  if (query.isPending) return <ListSkeleton />;
  if (query.isError) return <ErrorState error={query.error} onRetry={() => void query.refetch()} className="py-8" />;
  return <>{children(query.data)}</>;
}

function what(booking: BookingLite): string {
  const kind = booking.reservation_type === "dining" ? "Dining" : (booking.event_type?.name ?? "Event");
  return `${kind} · ${plural(booking.guest_count, "guest")}`;
}

function BookingRow({ booking, lead }: { booking: BookingLite; lead: React.ReactNode }) {
  return (
    <li>
      <Link
        to={`/admin/reservations/${booking.id}`}
        className="flex items-center gap-3 px-5 py-2.5 transition-colors hover:bg-ivory"
      >
        <span className="tnum w-[4.75rem] shrink-0 text-[13px] text-muted">{lead}</span>
        <span className="min-w-0 flex-1">
          <span className="block break-words text-sm font-medium leading-snug text-charcoal">{booking.contact_name}</span>
          <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
            {what(booking)}
            {booking.is_sample ? <SampleBadge /> : null}
          </span>
        </span>
        <BookingStatusBadge status={booking.status} className="shrink-0" />
      </Link>
    </li>
  );
}

function EmptyLine({ children }: { children: React.ReactNode }) {
  return <p className="px-5 pb-5 pt-3 text-[13px] leading-relaxed text-muted">{children}</p>;
}

/** Pending and confirmed reservations dated today, in time order. */
export function TodayReservationsPanel({ today, className }: { today: string; className?: string }) {
  const query = useActiveBookings(today, today, 12);
  const total = query.data?.total ?? 0;
  return (
    <Card className={className}>
      <CardHeader
        title="Today's reservations"
        description={formatDate(today, "full")}
        action={
          <Link to={`/admin/reservations?view=day&date=${today}`} className={seeAllClass}>
            Open the day
          </Link>
        }
      />
      <PanelBody query={query}>
        {(data) =>
          data.rows.length === 0 ? (
            <EmptyLine>No reservations are booked for today.</EmptyLine>
          ) : (
            <>
              <ul className="divide-y divide-line pb-2 pt-3">
                {data.rows.map((booking) => (
                  <BookingRow key={booking.id} booking={booking} lead={formatTime(booking.start_time)} />
                ))}
              </ul>
              {total > data.rows.length ? (
                <p className="px-5 pb-4 text-xs text-muted">
                  Showing the first {data.rows.length} of {total}.
                </p>
              ) : null}
            </>
          )
        }
      </PanelBody>
    </Card>
  );
}

/** Pending and confirmed reservations for the seven days after today, grouped by day. `wide` sets the days side by side. */
export function UpcomingReservationsPanel({ today, wide, className }: { today: string; wide?: boolean; className?: string }) {
  const from = addDays(today, 1);
  const to = addDays(today, 7);
  const query = useActiveBookings(from, to, 30);
  return (
    <Card className={className}>
      <CardHeader
        title="Next 7 days"
        description={query.data ? `${plural(query.data.total, "reservation")} from tomorrow` : "Reservations from tomorrow"}
        action={
          <Link to="/admin/reservations?view=calendar" className={seeAllClass}>
            Open the calendar
          </Link>
        }
      />
      <PanelBody query={query}>
        {(data) => {
          if (data.rows.length === 0) return <EmptyLine>Nothing is booked for the coming week yet.</EmptyLine>;
          const days = new Map<string, BookingLite[]>();
          for (const booking of data.rows) {
            const list = days.get(booking.event_date) ?? [];
            list.push(booking);
            days.set(booking.event_date, list);
          }
          return (
            <div className={cn("pb-2 pt-3", wide && "sm:grid sm:grid-cols-[repeat(auto-fit,minmax(18rem,1fr))] sm:gap-x-5 sm:gap-y-3 sm:px-5 sm:pb-5 sm:[&_a]:rounded-sm sm:[&_h3]:rounded-sm")}>
              {[...days.entries()].map(([date, bookings]) => (
                <section key={date}>
                  <h3 className="flex items-baseline justify-between gap-3 bg-ivory/70 px-5 py-1.5 text-xs text-muted">
                    <Link to={`/admin/reservations?view=day&date=${date}`} className="font-medium text-charcoal hover:underline">
                      {formatDate(date, "weekday")}
                    </Link>
                    <span>{relativeDay(date, today)}</span>
                  </h3>
                  <ul className="divide-y divide-line">
                    {bookings.map((booking) => (
                      <BookingRow key={booking.id} booking={booking} lead={formatTime(booking.start_time)} />
                    ))}
                  </ul>
                </section>
              ))}
              {data.total > data.rows.length ? (
                <p className="px-5 pb-2 pt-3 text-xs text-muted">
                  Showing the first {data.rows.length} of {data.total}.
                </p>
              ) : null}
            </div>
          );
        }}
      </PanelBody>
    </Card>
  );
}

/** Requests that have not been confirmed or declined yet, the longest-waiting first. */
export function PendingRequestsPanel({ today, className }: { today: string; className?: string }) {
  const query = usePendingBookings(6);
  const total = query.data?.total ?? 0;
  return (
    <Card className={className}>
      <CardHeader
        title="Pending requests"
        description={query.data ? (total === 0 ? "Nothing is waiting" : `${total} waiting for an answer`) : "Waiting for an answer"}
        action={
          <Link to="/admin/reservations?status=pending" className={seeAllClass}>
            See all
          </Link>
        }
      />
      <PanelBody query={query}>
        {(data) =>
          data.rows.length === 0 ? (
            <EmptyLine>Every request has been answered. New requests from the website appear here.</EmptyLine>
          ) : (
            <ul className="divide-y divide-line pb-2 pt-3">
              {data.rows.map((booking) => {
                const passed = booking.event_date < today;
                return (
                  <li key={booking.id}>
                    <Link
                      to={`/admin/reservations/${booking.id}`}
                      className="block px-5 py-2.5 transition-colors hover:bg-ivory"
                    >
                      <span className="flex items-center justify-between gap-3">
                        <span className="flex min-w-0 items-center gap-2">
                          <span className="truncate text-sm font-medium text-charcoal">{booking.contact_name}</span>
                          {booking.is_sample ? <SampleBadge /> : null}
                        </span>
                        <span className="shrink-0 text-xs text-muted">Sent {timeAgo(booking.created_at)}</span>
                      </span>
                      <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-muted">
                        <span>
                          {what(booking)} · {formatDate(booking.event_date, "weekday")}, {formatTime(booking.start_time)}
                        </span>
                        {passed ? (
                          <span className="inline-flex items-center gap-1 font-medium text-warning">
                            <TriangleAlert className="size-3" aria-hidden />
                            The date has passed
                          </span>
                        ) : null}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )
        }
      </PanelBody>
    </Card>
  );
}

function customerName(sale: SaleReportRow): string {
  return sale.customer?.full_name ?? "Walk-in";
}

/** Transactions that still have a balance due, oldest first. */
export function OpenBalancesPanel({ className }: { className?: string }) {
  const query = useOpenBalances(6);
  const total = query.data?.total ?? 0;
  return (
    <Card className={className}>
      <CardHeader
        title="Open balances"
        description={
          query.data
            ? total === 0
              ? "Every transaction is settled"
              : `${plural(total, "transaction")} with a balance due`
            : "Transactions with a balance due"
        }
        action={
          <Link to="/admin/sales?status=open&range=all" className={seeAllClass}>
            See all
          </Link>
        }
      />
      <PanelBody query={query}>
        {(data) =>
          data.rows.length === 0 ? (
            <EmptyLine>No transaction has an unpaid balance.</EmptyLine>
          ) : (
            <>
              <ul className="divide-y divide-line pb-2 pt-3">
                {data.rows.map((sale) => (
                  <li key={sale.id}>
                    <Link
                      to={`/admin/sales/${sale.id}`}
                      className="flex items-center justify-between gap-3 px-5 py-2.5 transition-colors hover:bg-ivory"
                    >
                      <span className="min-w-0">
                        <span className="flex items-center gap-2">
                          <span className="tnum truncate text-sm font-medium text-charcoal">{sale.reference}</span>
                          {sale.is_sample ? <SampleBadge /> : null}
                        </span>
                        <span className="block truncate text-xs text-muted">
                          {customerName(sale)} · {formatDate(sale.sale_date)}
                        </span>
                      </span>
                      <span className="tnum shrink-0 text-sm font-medium text-charcoal">{formatPeso(sale.balance_due)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
              {total > data.rows.length ? (
                <p className="px-5 pb-4 text-xs text-muted">
                  Showing the {data.rows.length} oldest of {total}.
                </p>
              ) : null}
            </>
          )
        }
      </PanelBody>
    </Card>
  );
}
