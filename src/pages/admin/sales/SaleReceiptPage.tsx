import { ArrowLeft, Printer } from "lucide-react";
import * as React from "react";
import { Link, useParams } from "react-router";
import { Button } from "@/components/ui/button";
import { EmptyState, ErrorState, LoadingBlock } from "@/components/ui/display";
import { useBusinessSettings } from "@/features/content/api";
import { type PaymentEntry, usePayments } from "@/features/payments/api";
import { type SaleDetail, useSale } from "@/features/sales/api";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { BRAND, paymentMethodLabels } from "@/lib/constants";
import { formatDate, formatDateTime } from "@/lib/dates";
import { formatNumber, formatPeso } from "@/lib/money";
import type { BusinessSettings } from "@/types/domain";

/**
 * A print-ready receipt. On screen it is a narrow white sheet with a Print
 * button; on paper only the sheet prints. It is an acknowledgement of the
 * sale and of payments received, not a BIR-registered receipt or invoice.
 */
export default function SaleReceiptPage() {
  const { id } = useParams();
  const sale = useSale(id);
  const payments = usePayments(id ? { saleId: id } : null);
  const { settings, isPending: settingsPending } = useBusinessSettings();

  useDocumentTitle(sale.data ? `Receipt ${sale.data.reference}` : "Receipt");

  if (sale.isPending || (sale.data && payments.isPending) || settingsPending) {
    return <LoadingBlock className="min-h-[50vh]" label="Preparing the receipt" />;
  }
  if (sale.isError) {
    return <ErrorState error={sale.error} onRetry={() => void sale.refetch()} title="The receipt could not be prepared" />;
  }
  if (!sale.data) {
    return (
      <EmptyState
        title="There is no transaction at this address"
        description="The receipt cannot be shown because the transaction was not found."
        action={
          <Button asChild variant="outline">
            <Link to="/admin/sales">Back to sales</Link>
          </Button>
        }
      />
    );
  }
  if (payments.isError) {
    return <ErrorState error={payments.error} onRetry={() => void payments.refetch()} title="The payments could not be loaded" />;
  }

  return <Receipt sale={sale.data} entries={payments.data ?? []} settings={settings} />;
}

function Receipt({ sale, entries, settings }: { sale: SaleDetail; entries: PaymentEntry[]; settings: BusinessSettings }) {
  const printedAt = React.useMemo(() => formatDateTime(new Date()), []);
  const voided = Boolean(sale.voided_at);
  const live = entries.filter((e) => !e.voided_at);
  const received = live.filter((e) => e.kind === "payment");
  const refunds = live.filter((e) => e.kind === "refund");
  const showLegalName = settings.legal_name && settings.legal_name.trim() !== settings.business_name.trim();
  const discountLabel =
    sale.discount_type === "percent" ? `Discount (${formatNumber(Number(sale.discount_value), 2)}%)` : "Discount";

  return (
    <div className="mx-auto w-full max-w-[26rem]">
      {/* Only the sheet prints; the dashboard around it is hidden by the shared print rules. */}
      <style>{`
        @media print {
          .receipt-sheet { border: 0 !important; box-shadow: none !important; padding: 0 !important; max-width: none !important; }
          .receipt-sheet, .receipt-sheet * { color: #000 !important; }
          .receipt-row { break-inside: avoid; }
        }
      `}</style>

      <div className="no-print mb-4 flex items-center justify-between gap-3">
        <Link
          to={`/admin/sales/${sale.id}`}
          className="inline-flex items-center gap-1.5 text-[13px] text-muted transition-colors hover:text-espresso"
        >
          <ArrowLeft className="size-3.5" aria-hidden />
          Back to {sale.reference}
        </Link>
        <Button onClick={() => window.print()}>
          <Printer aria-hidden />
          Print
        </Button>
      </div>

      <article className="receipt-sheet paper rounded-md border border-line bg-white p-6 text-[13px] leading-snug text-charcoal shadow-card sm:p-7">
        <header className="text-center">
          <img src={settings.logo_url || BRAND.logo} alt="" className="mx-auto mb-3 h-24 w-auto" />
          <p className="text-lg font-semibold leading-tight text-espresso">{settings.business_name}</p>
          {showLegalName ? <p className="mt-0.5">{settings.legal_name}</p> : null}
          {settings.address ? <p className="mt-1 whitespace-pre-line text-muted">{settings.address}</p> : null}
          {settings.phone ? <p className="text-muted">{settings.phone}</p> : null}
          {settings.tin ? <p className="text-muted">TIN {settings.tin}</p> : null}
        </header>

        {voided ? (
          <div className="mt-5 border-2 border-charcoal px-3 py-2 text-center" role="status">
            <p className="text-xl font-bold">VOIDED</p>
            <p className="mt-0.5">
              {formatDateTime(sale.voided_at)}
              {sale.void_reason ? ` · ${sale.void_reason}` : ""}
            </p>
          </div>
        ) : null}

        {sale.is_sample ? (
          <p className="mt-4 border border-line-strong px-3 py-1.5 text-center font-medium">
            Sample record. Not a real transaction.
          </p>
        ) : null}

        <div className="mt-5 border-y border-line-strong py-3">
          <h1 className="text-center text-base font-semibold">Receipt</h1>
          <dl className="mt-2 space-y-1">
            <MetaRow label="Reference" value={sale.reference} />
            <MetaRow label="Date" value={formatDate(sale.sale_date, "long")} />
            <MetaRow label="Customer" value={sale.customer?.full_name ?? "Walk-in"} />
            {sale.booking ? <MetaRow label="Reservation" value={sale.booking.reference} /> : null}
          </dl>
        </div>

        <table className="mt-3 w-full border-collapse">
          <thead>
            <tr className="border-b border-line-strong text-left text-xs text-muted">
              <th scope="col" className="py-1.5 pr-2 font-medium">
                Item
              </th>
              <th scope="col" className="py-1.5 pl-2 text-right font-medium">
                Amount
              </th>
            </tr>
          </thead>
          <tbody>
            {sale.items.map((item) => (
              <tr key={item.id} className="receipt-row border-b border-line align-top">
                <td className="py-1.5 pr-2">
                  <span className="block font-medium">{item.description}</span>
                  <span className="tnum block text-xs text-muted">
                    {formatNumber(Number(item.quantity), 2)} × {formatPeso(item.unit_price)}
                  </span>
                </td>
                <td className="tnum whitespace-nowrap py-1.5 pl-2 text-right">{formatPeso(item.line_total)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <dl className="mt-3 space-y-1">
          <AmountRow label="Subtotal" value={formatPeso(sale.subtotal)} />
          {sale.discount_amount > 0 ? <AmountRow label={discountLabel} value={`−${formatPeso(sale.discount_amount)}`} /> : null}
          <AmountRow label="Total" value={formatPeso(sale.total)} strong />
        </dl>

        <div className="mt-4 border-t border-line-strong pt-3">
          <h2 className="text-xs font-medium text-muted">Payments</h2>
          {received.length === 0 ? (
            <p className="mt-1">No payment received yet.</p>
          ) : (
            <ul className="mt-1 space-y-1">
              {received.map((entry) => (
                <EntryRow key={entry.id} entry={entry} />
              ))}
            </ul>
          )}
          {refunds.length > 0 ? (
            <>
              <h2 className="mt-3 text-xs font-medium text-muted">Refunds</h2>
              <ul className="mt-1 space-y-1">
                {refunds.map((entry) => (
                  <EntryRow key={entry.id} entry={entry} negative />
                ))}
              </ul>
            </>
          ) : null}
        </div>

        <dl className="mt-3 space-y-1 border-t border-line-strong pt-3">
          <AmountRow label="Total paid" value={formatPeso(sale.amount_paid)} />
          {sale.amount_refunded > 0 ? <AmountRow label="Total refunded" value={`−${formatPeso(sale.amount_refunded)}`} /> : null}
          <AmountRow label="Balance due" value={voided ? "—" : formatPeso(sale.balance_due)} strong />
        </dl>

        {settings.receipt_footer ? (
          <p className="mt-5 whitespace-pre-line border-t border-line pt-3 text-center">{settings.receipt_footer}</p>
        ) : null}

        <p className="mt-5 text-center text-xs text-muted">Printed {printedAt}</p>
      </article>
    </div>
  );
}

function MetaRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <dt className="text-muted">{label}</dt>
      <dd className="tnum min-w-0 break-words text-right font-medium">{value}</dd>
    </div>
  );
}

function AmountRow({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={strong ? "flex items-baseline justify-between gap-4 text-[15px] font-semibold" : "flex items-baseline justify-between gap-4"}>
      <dt>{label}</dt>
      <dd className="tnum whitespace-nowrap">{value}</dd>
    </div>
  );
}

function EntryRow({ entry, negative }: { entry: PaymentEntry; negative?: boolean }) {
  return (
    <li className="receipt-row flex items-baseline justify-between gap-4">
      <span className="min-w-0">
        <span className="tnum">{formatDateTime(entry.paid_at)}</span>
        <span className="text-muted">
          {" · "}
          {paymentMethodLabels[entry.method]}
          {entry.reference_no ? ` · Ref. ${entry.reference_no}` : ""}
        </span>
      </span>
      <span className="tnum whitespace-nowrap">
        {negative ? "−" : ""}
        {formatPeso(entry.amount)}
      </span>
    </li>
  );
}
