import { CalendarDays, Ellipsis, HandCoins, Pencil, ReceiptText, Trash2, Undo2 } from "lucide-react";
import * as React from "react";
import { Link, useNavigate, useParams } from "react-router";
import { toast } from "sonner";
import { PageHeader } from "@/components/admin/PageHeader";
import { BookingStatusBadge } from "@/components/admin/StatusBadges";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import {
  Card,
  CardBody,
  CardHeader,
  DescriptionItem,
  DescriptionList,
  EmptyState,
  ErrorState,
  LoadingBlock,
  SampleBadge,
} from "@/components/ui/display";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/menus";
import { useAuth } from "@/features/auth/AuthProvider";
import { type BookingDetail, convertBookingToSale, deleteBooking, useBooking } from "@/features/bookings/api";
import { BookingFormSheet } from "@/features/bookings/BookingFormSheet";
import { BookingNotes } from "@/features/bookings/BookingNotes";
import { BookingTimeline } from "@/features/bookings/BookingTimeline";
import {
  capacityText,
  capacityWarning,
  depositShortfall,
  depositState,
  nextStatuses,
  packageQuote,
  remainingBalance,
} from "@/features/bookings/helpers";
import { dayViewPath } from "@/features/bookings/params";
import { CancelBookingDialog, changeBookingStatus } from "@/features/bookings/status";
import { usePayments } from "@/features/payments/api";
import { RecordPaymentDialog, RefundDialog } from "@/features/payments/PaymentDialogs";
import { PaymentsTable } from "@/features/payments/PaymentsTable";
import { bookingSourceLabels, priceBasisLabels, reservationTypeLabels } from "@/lib/constants";
import { formatDate, formatDateTime, formatTimeRange, relativeDay, todayInManila } from "@/lib/dates";
import { getErrorMessage } from "@/lib/errors";
import { formatPeso } from "@/lib/money";
import { invalidateFinancials } from "@/lib/query";
import { cn, plural } from "@/lib/utils";
import type { BookingStatus } from "@/types/domain";

/** A label and a right-aligned figure, one per line, for the money panel. */
function MoneyRow({ label, children, strong }: { label: string; children: React.ReactNode; strong?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-2">
      <dt className={cn("text-sm", strong ? "font-medium text-charcoal" : "text-muted")}>{label}</dt>
      <dd className={cn("tnum text-right text-sm", strong ? "text-base font-semibold text-espresso" : "text-charcoal")}>{children}</dd>
    </div>
  );
}

/** What the conversion will put on the new transaction, mirroring the database function. */
function conversionLine(booking: BookingDetail): string {
  if (booking.quoted_total !== null) {
    return `The transaction starts with one line for the quoted total of ${formatPeso(booking.quoted_total)}.`;
  }
  const quote = packageQuote(booking.package, booking.guest_count);
  if (quote) return `No quoted total is set, so the transaction starts with the package price: ${quote.explanation}.`;
  return "No quoted total or package price is set, so the transaction starts with no items. Add them on the transaction afterwards.";
}

export default function ReservationDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { isAdmin } = useAuth();
  const today = todayInManila();

  const query = useBooking(id);
  const booking = query.data ?? null;
  const payments = usePayments(booking ? { bookingId: booking.id } : null);

  const [editOpen, setEditOpen] = React.useState(false);
  const [payOpen, setPayOpen] = React.useState(false);
  const [refundOpen, setRefundOpen] = React.useState(false);
  const [cancelOpen, setCancelOpen] = React.useState(false);
  const [convertOpen, setConvertOpen] = React.useState(false);
  const [deleteOpen, setDeleteOpen] = React.useState(false);
  const [moving, setMoving] = React.useState<BookingStatus | null>(null);

  if (query.isPending) {
    return (
      <>
        <PageHeader title="Reservation" back={{ to: "/admin/reservations", label: "Reservations" }} />
        <Card>
          <LoadingBlock label="Loading the reservation" className="min-h-72" />
        </Card>
      </>
    );
  }

  if (query.isError) {
    return (
      <>
        <PageHeader title="Reservation" back={{ to: "/admin/reservations", label: "Reservations" }} />
        <Card>
          <ErrorState error={query.error} onRetry={() => void query.refetch()} title="The reservation could not be loaded" />
        </Card>
      </>
    );
  }

  if (!booking) {
    return (
      <>
        <PageHeader title="Reservation not found" back={{ to: "/admin/reservations", label: "Reservations" }} />
        <Card>
          <EmptyState
            title="This reservation does not exist"
            description="The link may be wrong, or the reservation may have been deleted."
            action={
              <Button asChild variant="outline">
                <Link to="/admin/reservations">Go to reservations</Link>
              </Button>
            }
          />
        </Card>
      </>
    );
  }

  const converted = Boolean(booking.sale_id);
  const cancelled = booking.status === "cancelled";
  const allowed = nextStatuses(booking);
  const received = Number(booking.amount_paid) || 0;
  const balance = remainingBalance(booking);
  const shortfall = depositShortfall(booking);
  const deposit = depositState(booking);
  const subject = `Reservation ${booking.reference}`;
  const canRecordDeposit = !converted && !cancelled && (balance === null || balance > 0);
  const canRefund = isAdmin && !converted && received > 0;
  const canConvert = isAdmin && !converted && (booking.status === "confirmed" || booking.status === "completed");
  const eventReached = booking.event_date <= today;
  const warning =
    booking.reservation_type === "event" ? capacityWarning(booking.guest_count, booking.package, booking.event_type) : null;
  const relative = relativeDay(booking.event_date, today);

  async function move(next: BookingStatus) {
    if (!booking) return;
    setMoving(next);
    try {
      await changeBookingStatus(booking, next);
    } catch (e) {
      toast.error(getErrorMessage(e, "The status could not be changed."));
    } finally {
      setMoving(null);
    }
  }

  const statusButtons = (
    <>
      {booking.status === "pending" && allowed.includes("confirmed") ? (
        <Button onClick={() => void move("confirmed")} loading={moving === "confirmed"} disabled={moving !== null}>
          Confirm
        </Button>
      ) : null}
      {booking.status === "confirmed" && allowed.includes("completed") && eventReached ? (
        <Button onClick={() => void move("completed")} loading={moving === "completed"} disabled={moving !== null}>
          Mark completed
        </Button>
      ) : null}
      {booking.status === "completed" && allowed.includes("confirmed") ? (
        <Button variant="outline" onClick={() => void move("confirmed")} loading={moving === "confirmed"} disabled={moving !== null}>
          Move back to confirmed
        </Button>
      ) : null}
      {cancelled && allowed.includes("pending") ? (
        <Button variant="outline" onClick={() => void move("pending")} loading={moving === "pending"} disabled={moving !== null}>
          Reopen as pending
        </Button>
      ) : null}
      {allowed.includes("cancelled") ? (
        <Button variant="danger-outline" onClick={() => setCancelOpen(true)} disabled={moving !== null}>
          {booking.status === "pending" ? "Decline" : "Cancel reservation"}
        </Button>
      ) : null}
    </>
  );

  return (
    <>
      <PageHeader
        title={`Reservation ${booking.reference}`}
        back={{ to: "/admin/reservations", label: "Reservations" }}
        meta={
          <>
            <BookingStatusBadge status={booking.status} />
            {booking.is_sample ? <SampleBadge /> : null}
          </>
        }
        description={
          <>
            {booking.contact_name} · {formatDate(booking.event_date, "full")} ·{" "}
            {formatTimeRange(booking.start_time, booking.end_time)} · {plural(booking.guest_count, "guest")}
          </>
        }
        actions={
          <>
            {statusButtons}
            {canConvert ? (
              <Button variant="outline" onClick={() => setConvertOpen(true)} disabled={moving !== null}>
                <ReceiptText aria-hidden />
                Convert to sale
              </Button>
            ) : null}
            <Button variant="outline" onClick={() => setEditOpen(true)}>
              <Pencil aria-hidden />
              Edit
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="icon" aria-label="More actions">
                  <Ellipsis aria-hidden />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent>
                <DropdownMenuItem onSelect={() => navigate(dayViewPath(booking.event_date))}>
                  <CalendarDays aria-hidden />
                  See everything booked that day
                </DropdownMenuItem>
                {booking.customer ? (
                  <DropdownMenuItem onSelect={() => navigate(`/admin/reservations?new=1&customer=${booking.customer_id}`)}>
                    <CalendarDays aria-hidden />
                    New reservation for this customer
                  </DropdownMenuItem>
                ) : null}
                {isAdmin ? (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem tone="danger" onSelect={() => setDeleteOpen(true)}>
                      <Trash2 aria-hidden />
                      Delete reservation
                    </DropdownMenuItem>
                  </>
                ) : null}
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        }
      />

      {cancelled && booking.cancelled_reason ? (
        <p className="mb-4 rounded-sm border border-line-strong bg-sand px-4 py-3 text-sm text-charcoal">
          <span className="font-medium">Cancelled.</span> Reason: {booking.cancelled_reason}
        </p>
      ) : null}

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0 space-y-5">
          <Card>
            <CardHeader title="Reservation details" />
            <CardBody>
              <DescriptionList>
                <DescriptionItem label="Date">
                  {formatDate(booking.event_date, "full")}
                  {relative !== formatDate(booking.event_date) ? <span className="text-muted"> ({relative})</span> : null}
                </DescriptionItem>
                <DescriptionItem label="Time">
                  <span className="tnum">{formatTimeRange(booking.start_time, booking.end_time)}</span>
                  {booking.end_time && booking.end_time < booking.start_time ? <span className="text-muted"> (ends the next day)</span> : null}
                </DescriptionItem>
                <DescriptionItem label="Guests">
                  <span className="tnum">{booking.guest_count.toLocaleString("en-PH")}</span>
                  {warning ? <span className="mt-0.5 block text-[13px] text-warning">{warning}</span> : null}
                </DescriptionItem>
                <DescriptionItem label="Type">{reservationTypeLabels[booking.reservation_type]}</DescriptionItem>
                {booking.reservation_type === "event" ? (
                  <>
                    <DescriptionItem label="Event type">
                      {booking.event_type ? (
                        <>
                          {booking.event_type.name}
                          {capacityText(booking.event_type.min_guests, booking.event_type.max_guests) ? (
                            <span className="block text-[13px] text-muted">
                              Set for {capacityText(booking.event_type.min_guests, booking.event_type.max_guests)}
                            </span>
                          ) : null}
                        </>
                      ) : (
                        <span className="text-faint">Not decided yet</span>
                      )}
                    </DescriptionItem>
                    <DescriptionItem label="Package">
                      {booking.package ? (
                        <>
                          {booking.package.name}
                          <span className="tnum block text-[13px] text-muted">
                            {booking.package.price !== null
                              ? `${formatPeso(booking.package.price)} ${priceBasisLabels[booking.package.price_basis]}`
                              : "Price on request"}
                            {capacityText(booking.package.min_guests, booking.package.max_guests)
                              ? ` · ${capacityText(booking.package.min_guests, booking.package.max_guests)}`
                              : ""}
                          </span>
                        </>
                      ) : (
                        <span className="text-faint">No package selected</span>
                      )}
                    </DescriptionItem>
                  </>
                ) : null}
                <DescriptionItem label="How it was booked">{bookingSourceLabels[booking.source]}</DescriptionItem>
                <DescriptionItem label="Created">
                  <span className="tnum">{formatDateTime(booking.created_at)}</span>
                  {booking.creator?.full_name ? <span className="text-muted"> by {booking.creator.full_name}</span> : null}
                </DescriptionItem>
              </DescriptionList>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Requests and notes" />
            <CardBody>
              <BookingNotes booking={booking} />
            </CardBody>
          </Card>

          <Card>
            <CardHeader
              title="Deposits and payments"
              description={
                converted
                  ? "These entries now belong to the sales transaction. New payments and refunds are recorded there."
                  : "Money received for this reservation before it becomes a sale."
              }
              action={
                converted ? null : (
                  <>
                    {canRefund ? (
                      <Button variant="outline" size="sm" onClick={() => setRefundOpen(true)}>
                        <Undo2 aria-hidden />
                        Refund
                      </Button>
                    ) : null}
                    {canRecordDeposit ? (
                      <Button size="sm" onClick={() => setPayOpen(true)}>
                        <HandCoins aria-hidden />
                        Record deposit
                      </Button>
                    ) : null}
                  </>
                )
              }
            />
            <div className="pt-3">
              {payments.isPending ? (
                <LoadingBlock label="Loading payments" className="min-h-24" />
              ) : payments.isError ? (
                <ErrorState error={payments.error} onRetry={() => void payments.refetch()} title="Payments could not be loaded" />
              ) : (
                <PaymentsTable
                  entries={payments.data}
                  readOnly={converted}
                  emptyText={cancelled ? "No deposits were received." : "No deposits received yet."}
                />
              )}
            </div>
            {converted ? null : cancelled && received > 0 ? (
              <p className="border-t border-line px-5 py-3 text-[13px] text-muted">
                This reservation is cancelled and still holds {formatPeso(received)}.{" "}
                {isAdmin ? "Use Refund to return it." : "An administrator can issue the refund."}
              </p>
            ) : !cancelled && balance === 0 && received > 0 ? (
              <p className="border-t border-line px-5 py-3 text-[13px] text-muted">The quoted total has been received in full.</p>
            ) : null}
          </Card>

          <Card>
            <CardHeader title="Timeline" description="Every update and payment, newest first." className="pb-4" />
            <BookingTimeline bookingId={booking.id} />
          </Card>
        </div>

        <div className="space-y-5">
          <Card>
            <CardHeader title="Customer" />
            <CardBody>
              <dl className="space-y-4">
                <DescriptionItem label="Customer record">
                  {booking.customer ? (
                    <span className="flex flex-wrap items-center gap-2">
                      <Link to={`/admin/customers/${booking.customer.id}`} className="font-medium text-gold-deep underline-offset-4 hover:underline">
                        {booking.customer.full_name}
                      </Link>
                      {booking.customer.is_sample ? <SampleBadge /> : null}
                    </span>
                  ) : (
                    <span className="text-faint">—</span>
                  )}
                </DescriptionItem>
                <DescriptionItem label="Contact for this reservation">
                  <span className="font-medium">{booking.contact_name}</span>
                </DescriptionItem>
                <DescriptionItem label="Contact number">
                  <a href={`tel:${booking.contact_phone.replace(/[^\d+]/g, "")}`} className="tnum text-gold-deep underline-offset-4 hover:underline">
                    {booking.contact_phone}
                  </a>
                </DescriptionItem>
                <DescriptionItem label="Email">
                  {booking.contact_email ? (
                    <a href={`mailto:${booking.contact_email}`} className="text-gold-deep underline-offset-4 hover:underline">
                      {booking.contact_email}
                    </a>
                  ) : (
                    <span className="text-faint">Not given</span>
                  )}
                </DescriptionItem>
              </dl>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Price and deposit" />
            <CardBody className="pt-3">
              <dl className="divide-y divide-line">
                <MoneyRow label="Quoted total">
                  {booking.quoted_total !== null ? formatPeso(booking.quoted_total) : <span className="text-faint">Not set yet</span>}
                </MoneyRow>
                <MoneyRow label="Deposit required">
                  {Number(booking.deposit_required) > 0 ? formatPeso(booking.deposit_required) : <span className="text-muted">None</span>}
                </MoneyRow>
                <MoneyRow label="Received, less refunds">{formatPeso(received)}</MoneyRow>
                {converted ? null : (
                  <MoneyRow label="Remaining balance" strong>
                    {balance !== null ? formatPeso(balance) : "—"}
                  </MoneyRow>
                )}
              </dl>

              {converted ? (
                <div className="mt-3 rounded-sm border border-line bg-ivory px-3 py-3 text-[13px] leading-relaxed text-charcoal">
                  Converted to transaction{" "}
                  {booking.sale ? (
                    <Link to={`/admin/sales/${booking.sale.id}`} className="tnum font-medium text-gold-deep underline-offset-4 hover:underline">
                      {booking.sale.reference}
                    </Link>
                  ) : (
                    <Link to={`/admin/sales/${booking.sale_id}`} className="font-medium text-gold-deep underline-offset-4 hover:underline">
                      open it
                    </Link>
                  )}
                  . The balance, payments and refunds are kept there.
                </div>
              ) : (
                <>
                  <p
                    className={cn(
                      "mt-3 text-[13px]",
                      deposit.kind === "due" ? "text-danger" : deposit.kind === "partial" ? "text-warning" : "text-muted",
                    )}
                  >
                    {deposit.label}
                    {shortfall > 0 && deposit.kind === "partial" ? `, ${formatPeso(shortfall)} still to collect` : ""}
                    {balance === null ? ". No balance is shown until a quoted total is set." : ""}
                  </p>
                  {canConvert ? (
                    <p className="mt-3 border-t border-line pt-3 text-[13px] leading-relaxed text-muted">
                      When the booking goes ahead, convert it into a sales transaction so it counts as revenue. Deposits
                      move with it.
                    </p>
                  ) : !isAdmin && (booking.status === "confirmed" || booking.status === "completed") ? (
                    <p className="mt-3 border-t border-line pt-3 text-[13px] leading-relaxed text-muted">
                      An administrator converts this reservation into a sales transaction.
                    </p>
                  ) : null}
                </>
              )}
            </CardBody>
          </Card>
        </div>
      </div>

      <BookingFormSheet open={editOpen} onOpenChange={setEditOpen} booking={booking} />

      <RecordPaymentDialog
        open={payOpen}
        onOpenChange={setPayOpen}
        target={{ bookingId: booking.id }}
        subject={subject}
        balance={balance}
        suggestedAmount={shortfall > 0 ? shortfall : null}
        noun="deposit"
      />

      <RefundDialog
        open={refundOpen}
        onOpenChange={setRefundOpen}
        target={{ bookingId: booking.id }}
        subject={subject}
        refundable={Math.max(received, 0)}
      />

      <CancelBookingDialog
        booking={cancelOpen ? booking : null}
        mode={booking.status === "pending" ? "decline" : "cancel"}
        onOpenChange={(open) => (open ? undefined : setCancelOpen(false))}
      />

      <ConfirmDialog
        open={convertOpen}
        onOpenChange={setConvertOpen}
        title="Convert to a sales transaction?"
        description={
          <div className="space-y-2">
            <p>
              This creates one {booking.reservation_type === "dining" ? "restaurant" : "event"} sales transaction for{" "}
              <span className="font-medium text-charcoal">{booking.contact_name}</span>. {conversionLine(booking)}
            </p>
            <p>
              {received > 0 ? (
                <>
                  The <span className="font-medium text-charcoal">{formatPeso(received)}</span> already received moves
                  onto that transaction as the same entries, not copies, so nothing is counted twice.
                </>
              ) : (
                "No deposits have been received, so the transaction starts unpaid."
              )}
            </p>
            <p>
              Afterwards, payments are recorded on the transaction, and this reservation can no longer be cancelled or
              set back to pending unless the transaction is voided. It can be converted only once.
            </p>
          </div>
        }
        confirmLabel="Convert to sale"
        onConfirm={async () => {
          const saleId = await convertBookingToSale(booking.id);
          toast.success(`${booking.reference} was converted into a sales transaction.`);
          navigate(`/admin/sales/${saleId}`);
          void invalidateFinancials();
        }}
      />

      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="Delete this reservation?"
        description={
          received !== 0 || converted || (payments.data?.length ?? 0) > 0 ? (
            <>
              {booking.reference} has payments or a sales transaction on record, so the database will refuse to delete
              it. Cancel the reservation instead; its history stays intact.
            </>
          ) : (
            <>
              {booking.reference} for <span className="font-medium text-charcoal">{booking.contact_name}</span> and its
              timeline will be removed permanently. This cannot be undone. To keep a record, cancel it instead.
            </>
          )
        }
        confirmLabel="Delete reservation"
        tone="danger"
        onConfirm={async () => {
          await deleteBooking(booking.id);
          toast.success(`${booking.reference} was deleted.`);
          navigate("/admin/reservations", { replace: true });
          void invalidateFinancials();
        }}
      />
    </>
  );
}
