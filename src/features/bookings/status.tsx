import { Ban, Check, CircleDot, Clock } from "lucide-react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/ui/dialog";
import { bookingStatusLabels } from "@/lib/constants";
import { formatPeso } from "@/lib/money";
import { invalidateFinancials } from "@/lib/query";
import { cn } from "@/lib/utils";
import type { Booking, BookingStatus } from "@/types/domain";
import { setBookingStatus } from "./api";

const icons = { pending: Clock, confirmed: CircleDot, completed: Check, cancelled: Ban } as const;

const tones: Record<BookingStatus, string> = {
  pending: "text-warning",
  confirmed: "text-info",
  completed: "text-success",
  cancelled: "text-faint",
};

/** A compact status sign for tight spaces (the calendar). Icon shape and a spoken label carry the meaning, not colour. */
export function StatusMark({ status, className }: { status: BookingStatus; className?: string }) {
  const Icon = icons[status];
  return (
    <span className={cn("inline-flex shrink-0 items-center", tones[status], className)} title={bookingStatusLabels[status]}>
      <Icon className="size-3" aria-hidden />
      <span className="sr-only">{bookingStatusLabels[status]}: </span>
    </span>
  );
}

/** The key that explains the calendar's status signs. */
export function StatusLegend({ className }: { className?: string }) {
  return (
    <ul className={cn("flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted", className)} aria-label="Status key">
      {(Object.keys(icons) as BookingStatus[]).map((status) => {
        const Icon = icons[status];
        return (
          <li key={status} className="inline-flex items-center gap-1.5">
            <Icon className={cn("size-3", tones[status])} aria-hidden />
            {bookingStatusLabels[status]}
          </li>
        );
      })}
    </ul>
  );
}

type StatusTarget = Pick<Booking, "id" | "reference" | "status">;

function successMessage(booking: StatusTarget, next: BookingStatus): string {
  switch (next) {
    case "confirmed":
      return booking.status === "completed"
        ? `${booking.reference} moved back to confirmed.`
        : `${booking.reference} confirmed.`;
    case "completed":
      return `${booking.reference} marked as completed.`;
    case "cancelled":
      return `${booking.reference} cancelled.`;
    case "pending":
      return `${booking.reference} reopened as pending.`;
  }
}

/** Changes a reservation's status, refreshes everything that depends on it and confirms with a toast. Throws on failure. */
export async function changeBookingStatus(booking: StatusTarget, next: BookingStatus, reason?: string): Promise<void> {
  await setBookingStatus(booking.id, next, reason);
  await invalidateFinancials();
  toast.success(successMessage(booking, next));
}

interface CancelBookingDialogProps {
  /** The reservation to cancel; null keeps the dialog closed. */
  booking: (StatusTarget & Pick<Booking, "contact_name" | "amount_paid" | "sale_id">) | null;
  onOpenChange: (open: boolean) => void;
  /** "decline" words it for a request that was never confirmed. */
  mode?: "cancel" | "decline";
  onDone?: () => void;
}

/** Asks for the reason, then cancels the reservation. The reason is kept on the reservation and its timeline. */
export function CancelBookingDialog({ booking, onOpenChange, mode = "cancel", onDone }: CancelBookingDialogProps) {
  const held = booking && !booking.sale_id ? Number(booking.amount_paid) || 0 : 0;
  return (
    <ConfirmDialog
      open={booking !== null}
      onOpenChange={onOpenChange}
      title={mode === "decline" ? "Decline this request?" : "Cancel this reservation?"}
      description={
        booking ? (
          <>
            {booking.reference} for <span className="font-medium text-charcoal">{booking.contact_name}</span> will be
            marked as cancelled. It stays on record and can be reopened later.
            {held > 0 ? (
              <>
                {" "}
                <span className="font-medium text-charcoal">{formatPeso(held)}</span> in deposits has been received.
                Cancelling does not return it; an administrator issues the refund separately.
              </>
            ) : null}
          </>
        ) : null
      }
      confirmLabel={mode === "decline" ? "Decline request" : "Cancel reservation"}
      cancelLabel="Keep reservation"
      tone="danger"
      reason={{
        label: "Reason",
        placeholder: mode === "decline" ? "e.g. The venue is already booked on that date" : "e.g. The guest called to cancel",
        required: true,
      }}
      onConfirm={async (reason) => {
        if (!booking) return;
        await changeBookingStatus(booking, "cancelled", reason);
        onDone?.();
      }}
    />
  );
}
