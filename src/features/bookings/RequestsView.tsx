import { TriangleAlert } from "lucide-react";
import * as React from "react";
import { Link } from "react-router";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, EmptyState, ErrorState, LoadingBlock, SampleBadge } from "@/components/ui/display";
import { bookingSourceLabels } from "@/lib/constants";
import { formatDate, formatTimeRange, relativeDay, timeAgo, todayInManila } from "@/lib/dates";
import { getErrorMessage } from "@/lib/errors";
import { plural } from "@/lib/utils";
import { type BookingRow, usePendingBookings } from "./api";
import { bookingKind } from "./helpers";
import { reservationPath } from "./params";
import { CancelBookingDialog, changeBookingStatus } from "./status";

/** Reservations waiting for an answer, the longest-waiting first, with Confirm and Decline on each. */
export function RequestsView() {
  const today = todayInManila();
  const query = usePendingBookings();
  const [confirming, setConfirming] = React.useState<string | null>(null);
  const [declining, setDeclining] = React.useState<BookingRow | null>(null);

  async function confirm(row: BookingRow) {
    setConfirming(row.id);
    try {
      await changeBookingStatus(row, "confirmed");
    } catch (e) {
      toast.error(getErrorMessage(e, "The reservation could not be confirmed."));
    } finally {
      setConfirming(null);
    }
  }

  if (query.isPending) {
    return (
      <Card>
        <LoadingBlock label="Loading requests" />
      </Card>
    );
  }
  if (query.isError) {
    return (
      <Card>
        <ErrorState error={query.error} onRetry={() => void query.refetch()} title="Requests could not be loaded" />
      </Card>
    );
  }

  const { rows, total } = query.data;

  if (rows.length === 0) {
    return (
      <Card>
        <EmptyState
          title="No requests are waiting"
          description="Reservation requests sent from the website, and reservations saved as pending, wait here until they are confirmed or declined."
        />
      </Card>
    );
  }

  return (
    <section aria-label="Pending reservation requests">
      <p className="mb-3 text-sm text-muted">
        <span className="font-medium text-charcoal">{plural(total, "reservation")}</span> waiting for an answer, longest
        wait first.{total > rows.length ? ` Showing the first ${rows.length.toLocaleString("en-PH")}.` : ""}
      </p>
      <Card className="overflow-hidden">
        <ul className="divide-y divide-line">
          {rows.map((row) => {
            const passed = row.event_date < today;
            const busy = confirming === row.id;
            return (
              <li key={row.id} className="flex flex-col gap-4 p-4 sm:p-5 lg:flex-row lg:items-start lg:justify-between">
                <div className="min-w-0 space-y-1.5">
                  <p className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                    <Link to={reservationPath(row.id)} className="text-[15px] font-semibold text-charcoal hover:underline">
                      {row.contact_name}
                    </Link>
                    <span className="tnum text-[13px] text-muted">{row.reference}</span>
                    {row.is_sample ? <SampleBadge /> : null}
                  </p>
                  <p className="tnum text-sm text-charcoal">
                    {formatDate(row.event_date, "full")} · {formatTimeRange(row.start_time, row.end_time)} ·{" "}
                    {plural(row.guest_count, "guest")}
                  </p>
                  <p className="text-[13px] text-muted">
                    {bookingKind(row)} · <span className="tnum">{row.contact_phone}</span>
                    {row.contact_email ? <> · {row.contact_email}</> : null}
                  </p>
                  {row.special_requests ? (
                    <p className="max-w-2xl whitespace-pre-line text-[13px] leading-relaxed text-charcoal">
                      <span className="text-muted">Guest's request: </span>
                      {row.special_requests}
                    </p>
                  ) : null}
                  <p className="text-xs text-muted">
                    Received {timeAgo(row.created_at)} · {bookingSourceLabels[row.source]}
                  </p>
                  {passed ? (
                    <p className="flex items-center gap-1.5 text-[13px] text-warning">
                      <TriangleAlert className="size-4 shrink-0" aria-hidden />
                      The requested date has passed ({relativeDay(row.event_date, today)}).
                    </p>
                  ) : null}
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  <Button size="sm" onClick={() => void confirm(row)} loading={busy} disabled={confirming !== null && !busy}>
                    Confirm
                  </Button>
                  <Button size="sm" variant="danger-outline" onClick={() => setDeclining(row)} disabled={confirming !== null}>
                    Decline
                  </Button>
                  <Button size="sm" variant="ghost" asChild>
                    <Link to={reservationPath(row.id)}>Open</Link>
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      </Card>
      <CancelBookingDialog
        booking={declining}
        mode="decline"
        onOpenChange={(open) => (open ? undefined : setDeclining(null))}
      />
    </section>
  );
}
