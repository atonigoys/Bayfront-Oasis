import { Ban } from "lucide-react";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Badge, EmptyState, Table, TD, TH, THead, TR } from "@/components/ui/display";
import { Tooltip } from "@/components/ui/menus";
import { useAuth } from "@/features/auth/AuthProvider";
import { paymentMethodLabels } from "@/lib/constants";
import { formatDateTime } from "@/lib/dates";
import { formatPeso } from "@/lib/money";
import { cn } from "@/lib/utils";
import type { PaymentEntry } from "./api";
import { VoidPaymentDialog } from "./PaymentDialogs";

interface PaymentsTableProps {
  entries: PaymentEntry[];
  /** Text for the empty state. */
  emptyText?: string;
  /** Hide the void action, e.g. on a voided transaction. */
  readOnly?: boolean;
  className?: string;
}

/**
 * Every payment and refund recorded against a transaction or reservation.
 * Refunds show as negative amounts; voided entries stay listed, struck through.
 */
export function PaymentsTable({ entries, emptyText = "No payments recorded yet.", readOnly, className }: PaymentsTableProps) {
  const { isAdmin } = useAuth();
  const [voiding, setVoiding] = React.useState<PaymentEntry | null>(null);

  if (entries.length === 0) return <EmptyState title={emptyText} className={cn("py-8", className)} />;

  const canVoid = isAdmin && !readOnly;

  return (
    <>
      <div className={cn("overflow-x-auto", className)}>
        <Table>
          <THead>
            <tr>
              <TH>Reference</TH>
              <TH>Received</TH>
              <TH>Method</TH>
              <TH>Recorded by</TH>
              <TH numeric>Amount</TH>
              {canVoid ? <TH className="w-10"><span className="sr-only">Actions</span></TH> : null}
            </tr>
          </THead>
          <tbody>
            {entries.map((entry) => {
              const voided = Boolean(entry.voided_at);
              const refund = entry.kind === "refund";
              return (
                <TR key={entry.id} className={cn(voided && "text-faint")}>
                  <TD>
                    <span className={cn("tnum font-medium", voided ? "text-faint line-through" : "text-charcoal")}>
                      {entry.reference}
                    </span>
                    <span className="ml-2 inline-flex gap-1.5 align-middle">
                      {refund ? <Badge tone="warning">Refund</Badge> : null}
                      {voided ? <Badge tone="neutral">Voided</Badge> : null}
                    </span>
                    {entry.notes ? <span className="mt-0.5 block text-xs text-muted">{entry.notes}</span> : null}
                    {voided && entry.void_reason ? (
                      <span className="mt-0.5 block text-xs text-muted">Voided: {entry.void_reason}</span>
                    ) : null}
                  </TD>
                  <TD className="tnum whitespace-nowrap">{formatDateTime(entry.paid_at)}</TD>
                  <TD>
                    {paymentMethodLabels[entry.method]}
                    {entry.reference_no ? <span className="block text-xs text-muted">Ref. {entry.reference_no}</span> : null}
                  </TD>
                  <TD>{entry.receiver?.full_name ?? <span className="text-faint">—</span>}</TD>
                  <TD numeric className={cn("font-medium", voided ? "text-faint line-through" : "text-charcoal")}>
                    {refund ? "−" : ""}
                    {formatPeso(entry.amount)}
                  </TD>
                  {canVoid ? (
                    <TD>
                      {!voided ? (
                        <Tooltip label="Void this entry">
                          <Button variant="ghost" size="icon-sm" onClick={() => setVoiding(entry)} aria-label={`Void ${entry.reference}`}>
                            <Ban aria-hidden />
                          </Button>
                        </Tooltip>
                      ) : null}
                    </TD>
                  ) : null}
                </TR>
              );
            })}
          </tbody>
        </Table>
      </div>
      <VoidPaymentDialog entry={voiding} onOpenChange={(open) => (open ? undefined : setVoiding(null))} />
    </>
  );
}
