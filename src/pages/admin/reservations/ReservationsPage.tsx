import { Plus } from "lucide-react";
import * as React from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { PageHeader } from "@/components/admin/PageHeader";
import { Button } from "@/components/ui/button";
import { usePendingBookingCount } from "@/features/bookings/api";
import { BookingFormSheet } from "@/features/bookings/BookingFormSheet";
import { CalendarView } from "@/features/bookings/CalendarView";
import { DayView } from "@/features/bookings/DayView";
import { ListView } from "@/features/bookings/ListView";
import {
  type ParamChanges,
  parseType,
  parseView,
  reservationPath,
  type ReservationView,
  reservationViews,
} from "@/features/bookings/params";
import { RequestsView } from "@/features/bookings/RequestsView";
import { isISODate, todayInManila } from "@/lib/dates";
import { cn } from "@/lib/utils";

const descriptions: Record<ReservationView, string> = {
  calendar: "Every reservation by month. Choose a day to see it in full.",
  day: "Everything booked for one date, in time order.",
  list: "Search and filter all reservations.",
  requests: "Requests waiting to be confirmed or declined.",
};

export default function ReservationsPage() {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const today = todayInManila();

  const view = parseView(params);
  const dateParam = params.get("date");
  const date = isISODate(dateParam) ? dateParam : today;
  const type = parseType(params.get("type"));
  const formOpen = params.get("new") === "1";
  const pendingCount = usePendingBookingCount();

  const update = React.useCallback(
    (changes: ParamChanges) => {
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

  /** Each view keeps the date and type; filters that belong to the list stay with the list. */
  function viewLink(target: ReservationView): string {
    const next = new URLSearchParams();
    next.set("view", target);
    if (date !== today && (target === "calendar" || target === "day")) next.set("date", date);
    if (type && target !== "requests") next.set("type", type);
    if (target === "list") {
      for (const key of ["q", "status", "when", "from", "to"]) {
        const value = params.get(key);
        if (value) next.set(key, value);
      }
    }
    return `/admin/reservations?${next.toString()}`;
  }

  const openForm = () => update({ new: "1" });
  const pending = pendingCount.data ?? 0;

  return (
    <>
      <PageHeader
        title="Reservations"
        description={descriptions[view]}
        actions={
          <Button onClick={openForm}>
            <Plus aria-hidden />
            New reservation
          </Button>
        }
      />

      <nav aria-label="Reservation views" className="scrollbar-quiet mb-5 flex gap-6 overflow-x-auto border-b border-line no-print">
        {reservationViews.map((item) => {
          const current = item.value === view;
          return (
            <Link
              key={item.value}
              to={viewLink(item.value)}
              aria-current={current ? "page" : undefined}
              className={cn(
                "-mb-px flex shrink-0 items-center gap-2 border-b-2 pb-2.5 pt-1 text-sm transition-colors",
                current ? "border-gold font-medium text-espresso" : "border-transparent text-muted hover:text-charcoal",
              )}
            >
              {item.label}
              {item.value === "requests" && pending > 0 ? (
                <span className="tnum rounded-full bg-warning-wash px-1.5 text-xs font-semibold leading-5 text-warning">
                  {pending.toLocaleString("en-PH")}
                  <span className="sr-only"> waiting</span>
                </span>
              ) : null}
            </Link>
          );
        })}
      </nav>

      {view === "calendar" ? <CalendarView date={date} type={type} update={update} /> : null}
      {view === "day" ? <DayView date={date} type={type} update={update} onNew={openForm} /> : null}
      {view === "list" ? <ListView params={params} update={update} onNew={openForm} /> : null}
      {view === "requests" ? <RequestsView /> : null}

      <BookingFormSheet
        open={formOpen}
        onOpenChange={(open) => (open ? openForm() : update({ new: null, customer: null }))}
        initialCustomerId={params.get("customer")}
        initialDate={view === "day" ? date : null}
        onSaved={(saved) => navigate(reservationPath(saved.id))}
      />
    </>
  );
}
