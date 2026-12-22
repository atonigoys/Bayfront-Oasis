import { useMutation } from "@tanstack/react-query";
import * as React from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ConfirmDialog, Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader } from "@/components/ui/dialog";
import { Field, FormError } from "@/components/ui/field";
import { Input, MoneyInput, Select, Textarea } from "@/components/ui/input";
import { paymentMethodLabels, paymentMethods } from "@/lib/constants";
import { nowTimeInManila, todayInManila } from "@/lib/dates";
import { getErrorMessage } from "@/lib/errors";
import { formatPeso, parseAmount } from "@/lib/money";
import { invalidateFinancials } from "@/lib/query";
import type { PaymentMethod } from "@/types/domain";
import { type PaymentEntry, type PaymentTarget, recordPayment, recordRefund, voidPayment } from "./api";

interface RecordPaymentDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  target: PaymentTarget;
  /** What the payment is for, e.g. "TXN-261221-00012" or "Reservation RSV-7K2M9Q". */
  subject: string;
  /**
   * The most that can be received: the balance due. Null when a reservation
   * has no agreed price yet, in which case any deposit amount is accepted.
   */
  balance: number | null;
  /** Amount to start with. Defaults to the full balance. */
  suggestedAmount?: number | null;
  /** "Payment" on a transaction, "Deposit" on a reservation. */
  noun?: "payment" | "deposit";
  onRecorded?: () => void;
}

/** Records a full or partial payment: amount, method, reference number, date and time. */
export function RecordPaymentDialog({
  open,
  onOpenChange,
  target,
  subject,
  balance,
  suggestedAmount,
  noun = "payment",
  onRecorded,
}: RecordPaymentDialogProps) {
  const [amount, setAmount] = React.useState("");
  const [method, setMethod] = React.useState<PaymentMethod>("cash");
  const [referenceNo, setReferenceNo] = React.useState("");
  const [date, setDate] = React.useState(todayInManila());
  const [time, setTime] = React.useState("12:00");
  const [notes, setNotes] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!open) return;
    const start = suggestedAmount ?? balance;
    setAmount(start && start > 0 ? start.toFixed(2) : "");
    setMethod("cash");
    setReferenceNo("");
    setDate(todayInManila());
    setTime(nowTimeInManila());
    setNotes("");
    setError(null);
  }, [open, balance, suggestedAmount]);

  const mutation = useMutation({
    mutationFn: recordPayment,
    onSuccess: async (_id, input) => {
      await invalidateFinancials();
      toast.success(`${formatPeso(input.amount)} ${noun} recorded for ${subject}.`);
      onRecorded?.();
      onOpenChange(false);
    },
    onError: (e) => setError(getErrorMessage(e)),
  });

  const parsed = parseAmount(amount);
  const remainingAfter = balance != null && parsed != null ? Math.round((balance - parsed) * 100) / 100 : null;

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (parsed == null || parsed <= 0) return setError("Enter an amount greater than zero.");
    if (balance != null && parsed > balance) {
      return setError(`The amount is more than the balance due of ${formatPeso(balance)}.`);
    }
    if (!date || !time) return setError("Enter the date and time the money was received.");
    if (date > todayInManila()) return setError("The payment date cannot be in the future.");
    setError(null);
    mutation.mutate({
      target,
      amount: parsed,
      method,
      referenceNo: referenceNo.trim(),
      // The business runs on Philippine time (UTC+8, no daylight saving).
      paidAt: new Date(`${date}T${time.slice(0, 5)}:00+08:00`).toISOString(),
      notes: notes.trim(),
    });
  }

  const needsReference = method === "gcash" || method === "bank_transfer";

  return (
    <Dialog open={open} onOpenChange={(next) => (mutation.isPending ? undefined : onOpenChange(next))}>
      <DialogContent size="sm">
        <form onSubmit={submit} noValidate>
          <DialogHeader
            title={noun === "deposit" ? "Record a deposit" : "Record a payment"}
            description={
              balance != null ? (
                <>
                  {subject} · balance due <span className="font-medium text-charcoal">{formatPeso(balance)}</span>
                </>
              ) : (
                subject
              )
            }
          />
          <DialogBody className="space-y-4">
            <Field
              label="Amount received"
              hint={
                remainingAfter != null && remainingAfter >= 0
                  ? remainingAfter === 0
                    ? "This settles the balance in full."
                    : `Leaves ${formatPeso(remainingAfter)} still due.`
                  : undefined
              }
            >
              {(p) => <MoneyInput {...p} value={amount} onChange={(e) => setAmount(e.target.value)} autoFocus />}
            </Field>
            {balance != null && balance > 0 ? (
              <div className="-mt-2 flex flex-wrap gap-2">
                <Button variant="outline" size="sm" onClick={() => setAmount(balance.toFixed(2))}>
                  Full balance
                </Button>
                <Button variant="outline" size="sm" onClick={() => setAmount((Math.round(balance * 50) / 100).toFixed(2))}>
                  Half
                </Button>
              </div>
            ) : null}
            <div className="grid grid-cols-2 gap-3">
              <Field label="Method">
                {(p) => (
                  <Select {...p} value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod)}>
                    {paymentMethods.map((m) => (
                      <option key={m} value={m}>
                        {paymentMethodLabels[m]}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
              <Field label="Reference number" optional={!needsReference} hint={needsReference ? "From the transfer or GCash receipt." : undefined}>
                {(p) => <Input {...p} value={referenceNo} onChange={(e) => setReferenceNo(e.target.value)} maxLength={120} autoComplete="off" />}
              </Field>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Date received">
                {(p) => <Input {...p} type="date" value={date} max={todayInManila()} onChange={(e) => setDate(e.target.value)} />}
              </Field>
              <Field label="Time">
                {(p) => <Input {...p} type="time" value={time} onChange={(e) => setTime(e.target.value)} />}
              </Field>
            </div>
            <Field label="Note" optional>
              {(p) => <Textarea {...p} rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={500} />}
            </Field>
            <FormError message={error} />
          </DialogBody>
          <DialogFooter>
            <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={mutation.isPending}>
              Cancel
            </Button>
            <Button type="submit" loading={mutation.isPending}>
              Record {noun}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

interface RefundDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  target: PaymentTarget;
  subject: string;
  /** Collected and not yet refunded: the most that can be returned. */
  refundable: number;
  onRecorded?: () => void;
}

/** Records money returned to the customer, with the reason. Administrators only. */
export function RefundDialog({ open, onOpenChange, target, subject, refundable, onRecorded }: RefundDialogProps) {
  const [amount, setAmount] = React.useState("");
  const [method, setMethod] = React.useState<PaymentMethod>("cash");
  const [referenceNo, setReferenceNo] = React.useState("");
  const [reason, setReason] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!open) return;
    setAmount(refundable > 0 ? refundable.toFixed(2) : "");
    setMethod("cash");
    setReferenceNo("");
    setReason("");
    setError(null);
  }, [open, refundable]);

  const mutation = useMutation({
    mutationFn: recordRefund,
    onSuccess: async (_id, input) => {
      await invalidateFinancials();
      toast.success(`${formatPeso(input.amount)} refund recorded for ${subject}.`);
      onRecorded?.();
      onOpenChange(false);
    },
    onError: (e) => setError(getErrorMessage(e)),
  });

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const parsed = parseAmount(amount);
    if (parsed == null || parsed <= 0) return setError("Enter an amount greater than zero.");
    if (parsed > refundable) return setError(`Only ${formatPeso(refundable)} has been collected and not yet refunded.`);
    if (!reason.trim()) return setError("Give a reason for the refund.");
    setError(null);
    mutation.mutate({ target, amount: parsed, method, reason: reason.trim(), referenceNo: referenceNo.trim() });
  }

  return (
    <Dialog open={open} onOpenChange={(next) => (mutation.isPending ? undefined : onOpenChange(next))}>
      <DialogContent size="sm">
        <form onSubmit={submit} noValidate>
          <DialogHeader
            title="Issue a refund"
            description={
              <>
                {subject} · up to <span className="font-medium text-charcoal">{formatPeso(refundable)}</span> can be
                refunded
              </>
            }
          />
          <DialogBody className="space-y-4">
            <Field label="Amount to refund">
              {(p) => <MoneyInput {...p} value={amount} onChange={(e) => setAmount(e.target.value)} autoFocus />}
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Returned by">
                {(p) => (
                  <Select {...p} value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod)}>
                    {paymentMethods.map((m) => (
                      <option key={m} value={m}>
                        {paymentMethodLabels[m]}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
              <Field label="Reference number" optional>
                {(p) => <Input {...p} value={referenceNo} onChange={(e) => setReferenceNo(e.target.value)} maxLength={120} autoComplete="off" />}
              </Field>
            </div>
            <Field label="Reason" hint="Shown on the transaction history and in the audit log.">
              {(p) => <Textarea {...p} rows={2} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} />}
            </Field>
            <FormError message={error} />
          </DialogBody>
          <DialogFooter>
            <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={mutation.isPending}>
              Cancel
            </Button>
            <Button type="submit" variant="danger" loading={mutation.isPending}>
              Issue refund
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Confirms voiding one payment or refund entry, and asks for the reason. Administrators only. */
export function VoidPaymentDialog({
  entry,
  onOpenChange,
  onVoided,
}: {
  /** The entry to void; null keeps the dialog closed. */
  entry: PaymentEntry | null;
  onOpenChange: (open: boolean) => void;
  onVoided?: () => void;
}) {
  return (
    <ConfirmDialog
      open={entry !== null}
      onOpenChange={onOpenChange}
      title={entry?.kind === "refund" ? "Void this refund?" : "Void this payment?"}
      description={
        entry ? (
          <>
            {entry.reference} for <span className="font-medium text-charcoal">{formatPeso(entry.amount)}</span> will be
            marked as voided and no longer counted. It stays on record with your reason. Use this only for an entry made
            in error; to return money to a customer, issue a refund instead.
          </>
        ) : null
      }
      confirmLabel="Void entry"
      tone="danger"
      reason={{ label: "Reason", placeholder: "e.g. Entered on the wrong transaction", required: true }}
      onConfirm={async (reason) => {
        if (!entry) return;
        await voidPayment(entry.id, reason);
        await invalidateFinancials();
        toast.success(`${entry.reference} was voided.`);
        onVoided?.();
      }}
    />
  );
}
