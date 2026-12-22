import { useQuery } from "@tanstack/react-query";
import { unwrap } from "@/lib/errors";
import { qk } from "@/lib/query";
import { db } from "@/lib/db";
import type { Payment, PaymentMethod } from "@/types/domain";

/** A payment or refund entry, with the name of the staff member who recorded it. */
export interface PaymentEntry extends Payment {
  receiver: { full_name: string } | null;
}

/** What a payment or refund is recorded against: a sales transaction, or a reservation (a deposit). */
export type PaymentTarget = { saleId: string; bookingId?: undefined } | { bookingId: string; saleId?: undefined };

const entrySelect = "*, receiver:profiles!received_by(full_name)";

/** All entries (payments, refunds and voided entries) for one transaction or reservation, oldest first. */
export async function fetchPayments(target: PaymentTarget): Promise<PaymentEntry[]> {
  let query = db.from("payments").select(entrySelect).order("paid_at", { ascending: true });
  query = target.saleId ? query.eq("sale_id", target.saleId) : query.eq("booking_id", target.bookingId as string);
  return (unwrap(await query) as PaymentEntry[] | null) ?? [];
}

export function usePayments(target: PaymentTarget | null) {
  const id = target ? (target.saleId ?? target.bookingId) : null;
  return useQuery({
    queryKey: [...qk.payments, target?.saleId ? "sale" : "booking", id],
    queryFn: () => fetchPayments(target as PaymentTarget),
    enabled: Boolean(id),
  });
}

export interface RecordPaymentInput {
  target: PaymentTarget;
  amount: number;
  method: PaymentMethod;
  referenceNo?: string | null;
  /** ISO timestamp. Defaults to now. */
  paidAt?: string | null;
  notes?: string | null;
}

/** Records money received. The database rejects amounts above the balance due. */
export async function recordPayment(input: RecordPaymentInput): Promise<string> {
  const { data, error } = await db.rpc("record_payment", {
    p_sale_id: input.target.saleId ?? null,
    p_booking_id: input.target.bookingId ?? null,
    p_amount: input.amount,
    p_method: input.method,
    p_reference_no: input.referenceNo || null,
    p_paid_at: input.paidAt || null,
    p_notes: input.notes || null,
  });
  if (error) throw error;
  return data as string;
}

export interface RecordRefundInput {
  target: PaymentTarget;
  amount: number;
  method: PaymentMethod;
  reason: string;
  referenceNo?: string | null;
}

/** Records money returned to the customer. Administrators only. */
export async function recordRefund(input: RecordRefundInput): Promise<string> {
  const { data, error } = await db.rpc("record_refund", {
    p_sale_id: input.target.saleId ?? null,
    p_booking_id: input.target.bookingId ?? null,
    p_amount: input.amount,
    p_method: input.method,
    p_reason: input.reason,
    p_reference_no: input.referenceNo || null,
  });
  if (error) throw error;
  return data as string;
}

/** Cancels an entry made in error. The entry stays on record, marked as voided. Administrators only. */
export async function voidPayment(paymentId: string, reason: string): Promise<void> {
  const { error } = await db.rpc("void_payment", { p_payment_id: paymentId, p_reason: reason });
  if (error) throw error;
}
