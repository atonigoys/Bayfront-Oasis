import { Ban, Check, CircleAlert, CircleDashed, CircleDot, Clock, Undo2 } from "lucide-react";
import { Badge, type BadgeProps } from "@/components/ui/display";
import { bookingStatusLabels, NO_PRICE_LABEL, paymentStatusLabels, saleHasNoPrice } from "@/lib/constants";
import type { BookingStatus, PaymentStatus, Sale } from "@/types/domain";

/** Each status pairs a colour with an icon and a word, so it reads without colour. */

const bookingTones: Record<BookingStatus, BadgeProps["tone"]> = {
  pending: "warning",
  confirmed: "info",
  completed: "success",
  cancelled: "neutral",
};

const bookingIcons = {
  pending: Clock,
  confirmed: CircleDot,
  completed: Check,
  cancelled: Ban,
} as const;

export function BookingStatusBadge({ status, className }: { status: BookingStatus; className?: string }) {
  const Icon = bookingIcons[status];
  return (
    <Badge tone={bookingTones[status]} className={className}>
      <Icon className="size-3" aria-hidden />
      {bookingStatusLabels[status]}
    </Badge>
  );
}

const paymentTones: Record<PaymentStatus, BadgeProps["tone"]> = {
  paid: "success",
  partial: "warning",
  unpaid: "danger",
  refunded: "neutral",
};

const paymentIcons = {
  paid: Check,
  partial: CircleDashed,
  unpaid: Clock,
  refunded: Undo2,
} as const;

export function PaymentStatusBadge({ status, className }: { status: PaymentStatus; className?: string }) {
  const Icon = paymentIcons[status];
  return (
    <Badge tone={paymentTones[status]} className={className}>
      <Icon className="size-3" aria-hidden />
      {paymentStatusLabels[status]}
    </Badge>
  );
}

/** Payment status for a sale, "Voided" when it has been voided, or "No price set" while it has nothing to bill. */
export function SaleStatusBadge({
  sale,
  className,
}: {
  sale: Pick<Sale, "payment_status" | "voided_at" | "subtotal">;
  className?: string;
}) {
  if (sale.voided_at) {
    return (
      <Badge tone="neutral" className={className}>
        <Ban className="size-3" aria-hidden />
        Voided
      </Badge>
    );
  }
  if (saleHasNoPrice(sale)) {
    return (
      <Badge tone="warning" className={className}>
        <CircleAlert className="size-3" aria-hidden />
        {NO_PRICE_LABEL}
      </Badge>
    );
  }
  return <PaymentStatusBadge status={sale.payment_status} className={className} />;
}
