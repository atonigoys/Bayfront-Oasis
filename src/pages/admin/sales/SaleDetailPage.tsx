import { Ban, Ellipsis, HandCoins, Pencil, Printer, Undo2 } from "lucide-react";
import * as React from "react";
import { Link, useParams, useSearchParams } from "react-router";
import { toast } from "sonner";
import { PageHeader } from "@/components/admin/PageHeader";
import { SaleStatusBadge } from "@/components/admin/StatusBadges";
import { Button } from "@/components/ui/button";
import { ConfirmDialog, Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader } from "@/components/ui/dialog";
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
  Table,
  TD,
  TFoot,
  TH,
  THead,
  TR,
} from "@/components/ui/display";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/menus";
import { useAuth } from "@/features/auth/AuthProvider";
import { usePayments } from "@/features/payments/api";
import { RecordPaymentDialog, RefundDialog } from "@/features/payments/PaymentDialogs";
import { PaymentsTable } from "@/features/payments/PaymentsTable";
import { type SaleDetail, useSale, voidSale } from "@/features/sales/api";
import { SaleHistory } from "@/features/sales/SaleHistory";
import { saleCategoryLabels, saleHasNoPrice } from "@/lib/constants";
import { formatDate, formatDateTime } from "@/lib/dates";
import { formatNumber, formatPeso, toCentavos } from "@/lib/money";
import { invalidateFinancials } from "@/lib/query";
import { cn } from "@/lib/utils";

export default function SaleDetailPage() {
  const { id } = useParams();
  const sale = useSale(id);

  if (sale.isPending) return <LoadingBlock className="min-h-[50vh]" label="Loading the transaction" />;
  if (sale.isError) {
    return <ErrorState error={sale.error} onRetry={() => void sale.refetch()} title="The transaction could not be loaded" />;
  }
  if (!sale.data) {
    return (
      <>
        <PageHeader title="Transaction not found" back={{ to: "/admin/sales", label: "Sales" }} />
        <Card>
          <EmptyState
            title="There is no transaction at this address"
            description="It may have been opened from an old link. Find it by reference in the sales list."
            action={
              <Button asChild variant="outline">
                <Link to="/admin/sales">Back to sales</Link>
              </Button>
            }
          />
        </Card>
      </>
    );
  }
  return <SaleView sale={sale.data} />;
}

function SaleView({ sale }: { sale: SaleDetail }) {
  const { isAdmin } = useAuth();
  const [params, setParams] = useSearchParams();
  const payments = usePayments({ saleId: sale.id });

  const [payOpen, setPayOpen] = React.useState(false);
  const [refundOpen, setRefundOpen] = React.useState(false);
  const [voidOpen, setVoidOpen] = React.useState(false);
  const [voidBlockedOpen, setVoidBlockedOpen] = React.useState(false);

  const voided = Boolean(sale.voided_at);
  const refundable = Math.max(toCentavos(sale.amount_paid) - toCentavos(sale.amount_refunded), 0) / 100;
  const canPay = !voided && sale.balance_due > 0;
  const canRefund = isAdmin && refundable > 0;
  const canVoid = isAdmin && !voided;

  // "Save and record payment" arrives here with ?pay=1: open the dialog once, then tidy the address.
  const wantsPayment = params.get("pay") === "1";
  React.useEffect(() => {
    if (!wantsPayment) return;
    if (canPay) setPayOpen(true);
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete("pay");
        return next;
      },
      { replace: true },
    );
  }, [wantsPayment, canPay, setParams]);

  const entries = payments.data ?? [];
  const historyVersion = `${sale.updated_at}|${entries.map((e) => `${e.id}${e.voided_at ? "v" : ""}`).join(",")}`;
  const relatedIds = [...sale.items.map((i) => i.id), ...entries.map((e) => e.id)];

  const discountLabel =
    sale.discount_type === "percent" ? `Discount (${formatNumber(Number(sale.discount_value), 2)}%)` : "Discount";

  return (
    <>
      <PageHeader
        title={sale.reference}
        description={`${saleCategoryLabels[sale.category]} transaction · ${formatDate(sale.sale_date, "long")}`}
        back={{ to: "/admin/sales", label: "Sales" }}
        meta={
          <>
            <SaleStatusBadge sale={sale} />
            {sale.is_sample ? <SampleBadge /> : null}
          </>
        }
        actions={
          <>
            {canPay ? (
              <Button onClick={() => setPayOpen(true)}>
                <HandCoins aria-hidden />
                Record payment
              </Button>
            ) : null}
            <Button asChild variant="outline">
              <Link to={`/admin/sales/${sale.id}/receipt`}>
                <Printer aria-hidden />
                Print receipt
              </Link>
            </Button>
            {!voided ? (
              <Button asChild variant="outline">
                <Link to={`/admin/sales/${sale.id}/edit`}>
                  <Pencil aria-hidden />
                  Edit
                </Link>
              </Button>
            ) : null}
            {canRefund || canVoid ? (
              // Not modal: its items open dialogs, which manage focus and outside clicks themselves.
              <DropdownMenu modal={false}>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline" size="icon" aria-label="More actions">
                    <Ellipsis aria-hidden />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent>
                  {canRefund ? (
                    <DropdownMenuItem onSelect={() => setRefundOpen(true)}>
                      <Undo2 aria-hidden />
                      Issue refund
                    </DropdownMenuItem>
                  ) : null}
                  {canVoid ? (
                    <DropdownMenuItem tone="danger" onSelect={() => (refundable > 0 ? setVoidBlockedOpen(true) : setVoidOpen(true))}>
                      <Ban aria-hidden />
                      Void transaction
                    </DropdownMenuItem>
                  ) : null}
                </DropdownMenuContent>
              </DropdownMenu>
            ) : null}
          </>
        }
      />

      {voided ? (
        <div role="status" className="mb-6 rounded-md border border-line-strong bg-sand px-4 py-3 text-sm leading-relaxed text-charcoal">
          <p className="font-semibold">This transaction was voided.</p>
          <p className="text-muted">
            {formatDateTime(sale.voided_at)}
            {sale.voider?.full_name ? ` by ${sale.voider.full_name}` : ""}. It is kept on record but left out of sales totals and
            reports.
          </p>
          {sale.void_reason ? <p className="mt-1">Reason: {sale.void_reason}</p> : null}
        </div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
        <div className="min-w-0 space-y-6">
          <Card>
            <CardHeader title="Items" />
            <div className="pt-3">
              <Table className="min-w-[30rem]">
                <THead>
                  <tr>
                    <TH>Description</TH>
                    <TH numeric>Qty</TH>
                    <TH numeric>Unit price</TH>
                    <TH numeric>Amount</TH>
                  </tr>
                </THead>
                <tbody>
                  {sale.items.length === 0 ? (
                    <TR>
                      <TD colSpan={4} className="py-6 text-center text-muted">
                        This transaction has no items.
                      </TD>
                    </TR>
                  ) : (
                    sale.items.map((item) => (
                      <TR key={item.id}>
                        <TD className="font-medium">{item.description}</TD>
                        <TD numeric>{formatNumber(Number(item.quantity), 2)}</TD>
                        <TD numeric>{formatPeso(item.unit_price)}</TD>
                        <TD numeric className="font-medium">
                          {formatPeso(item.line_total)}
                        </TD>
                      </TR>
                    ))
                  )}
                </tbody>
                <TFoot>
                  <tr>
                    <TD colSpan={3} className="py-2 text-right font-normal text-muted">
                      Subtotal
                    </TD>
                    <TD numeric className="py-2 font-normal">
                      {formatPeso(sale.subtotal)}
                    </TD>
                  </tr>
                  {sale.discount_type !== "none" || sale.discount_amount > 0 ? (
                    <tr>
                      <TD colSpan={3} className="py-2 text-right font-normal text-muted">
                        {discountLabel}
                      </TD>
                      <TD numeric className="py-2 font-normal">
                        {sale.discount_amount > 0 ? `−${formatPeso(sale.discount_amount)}` : formatPeso(0)}
                      </TD>
                    </tr>
                  ) : null}
                  <tr>
                    <TD colSpan={3} className="text-right">
                      Total
                    </TD>
                    <TD numeric className={cn("text-base font-semibold text-espresso", voided && "text-muted line-through")}>
                      {formatPeso(sale.total)}
                    </TD>
                  </tr>
                </TFoot>
              </Table>
            </div>
          </Card>

          <Card>
            <CardHeader
              title="Payments and refunds"
              description="Every entry recorded against this transaction, oldest first."
              action={
                canPay ? (
                  <Button variant="outline" size="sm" onClick={() => setPayOpen(true)}>
                    Record payment
                  </Button>
                ) : null
              }
            />
            <div className="pt-3">
              {payments.isPending ? (
                <LoadingBlock label="Loading payments" className="min-h-24" />
              ) : payments.isError ? (
                <ErrorState error={payments.error} onRetry={() => void payments.refetch()} title="The payments could not be loaded" className="py-6" />
              ) : (
                <PaymentsTable
                  entries={entries}
                  emptyText={voided ? "No payments were recorded." : "No payments recorded yet."}
                  readOnly={voided}
                />
              )}
            </div>
          </Card>

          {isAdmin ? (
            <Card>
              <CardHeader title="Change history" />
              <CardBody className="pt-3">
                <SaleHistory saleId={sale.id} relatedIds={relatedIds} version={historyVersion} />
              </CardBody>
            </Card>
          ) : null}
        </div>

        <aside className="space-y-6">
          <Card>
            <CardHeader title="Payment summary" />
            <CardBody className="pt-3">
              <dl className="space-y-2 text-sm">
                <SummaryRow label="Total billed" value={formatPeso(sale.total)} />
                <SummaryRow label="Collected" value={formatPeso(sale.amount_paid)} />
                {sale.amount_refunded > 0 ? <SummaryRow label="Refunded" value={`−${formatPeso(sale.amount_refunded)}`} /> : null}
                <div className="flex items-baseline justify-between gap-4 border-t border-line-strong pt-3">
                  <dt className="font-medium text-charcoal">Balance due</dt>
                  <dd className={cn("tnum text-2xl font-semibold", voided ? "text-muted" : "text-espresso")}>
                    {voided ? "—" : formatPeso(sale.balance_due)}
                  </dd>
                </div>
              </dl>
              <p className="mt-3 text-xs leading-snug text-faint">
                {voided
                  ? "A voided transaction has nothing to collect."
                  : sale.payment_status === "refunded"
                    ? "Everything collected has been refunded, so nothing further is due."
                    : sale.balance_due > 0
                      ? "Billed is what was sold; collected is what has actually been received."
                      : saleHasNoPrice(sale)
                        ? "No price has been set. Edit this transaction to add its items and prices."
                        : "Paid in full."}
              </p>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Customer" />
            <CardBody className="pt-3 text-sm">
              {sale.customer ? (
                <>
                  <p className="flex flex-wrap items-center gap-2">
                    <Link
                      to={`/admin/customers/${sale.customer.id}`}
                      className="font-medium text-espresso underline-offset-4 hover:underline"
                    >
                      {sale.customer.full_name}
                    </Link>
                    {sale.customer.is_sample ? <SampleBadge /> : null}
                  </p>
                  {sale.customer.phone ? (
                    <p className="mt-1">
                      <a href={`tel:${sale.customer.phone.replace(/[^\d+]/g, "")}`} className="tnum text-muted hover:text-charcoal">
                        {sale.customer.phone}
                      </a>
                    </p>
                  ) : null}
                  {sale.customer.email ? (
                    <p className="mt-0.5 break-all">
                      <a href={`mailto:${sale.customer.email}`} className="text-muted hover:text-charcoal">
                        {sale.customer.email}
                      </a>
                    </p>
                  ) : null}
                  {!sale.customer.phone && !sale.customer.email ? <p className="mt-1 text-muted">No contact details on file.</p> : null}
                </>
              ) : (
                <p className="text-muted">Walk-in sale. No customer record is attached.</p>
              )}
              {sale.booking ? (
                <p className="mt-4 border-t border-line pt-3 text-[13px] leading-snug text-muted">
                  From reservation{" "}
                  <Link to={`/admin/reservations/${sale.booking.id}`} className="font-medium text-gold-deep underline-offset-4 hover:underline">
                    {sale.booking.reference}
                  </Link>{" "}
                  for {formatDate(sale.booking.event_date)}. Deposits taken on the reservation are counted here.
                </p>
              ) : null}
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Record" />
            <CardBody className="pt-3">
              <DescriptionList className="sm:grid-cols-1">
                <DescriptionItem label="Recorded">
                  {formatDateTime(sale.created_at)}
                  {sale.creator?.full_name ? ` by ${sale.creator.full_name}` : sale.is_sample ? " (sample data)" : ""}
                </DescriptionItem>
                <DescriptionItem label="Last updated">{formatDateTime(sale.updated_at)}</DescriptionItem>
                <DescriptionItem label="Notes">
                  {sale.notes ? <span className="whitespace-pre-wrap">{sale.notes}</span> : <span className="text-faint">None</span>}
                </DescriptionItem>
              </DescriptionList>
            </CardBody>
          </Card>
        </aside>
      </div>

      <RecordPaymentDialog
        open={payOpen}
        onOpenChange={setPayOpen}
        target={{ saleId: sale.id }}
        subject={sale.reference}
        balance={sale.balance_due}
      />

      {isAdmin ? (
        <>
          <RefundDialog
            open={refundOpen}
            onOpenChange={setRefundOpen}
            target={{ saleId: sale.id }}
            subject={sale.reference}
            refundable={refundable}
          />

          <ConfirmDialog
            open={voidOpen}
            onOpenChange={setVoidOpen}
            title={`Void ${sale.reference}?`}
            description={
              <>
                The transaction of <span className="font-medium text-charcoal">{formatPeso(sale.total)}</span> will be marked as
                voided and left out of sales totals and reports. It stays on record with your reason and cannot be edited
                afterwards.
                {sale.booking ? " The reservation it came from will be free to convert again." : ""}
              </>
            }
            confirmLabel="Void transaction"
            tone="danger"
            reason={{ label: "Reason", placeholder: "e.g. Entered twice by mistake", required: true }}
            onConfirm={async (reason) => {
              await voidSale(sale.id, reason);
              await invalidateFinancials();
              toast.success(`${sale.reference} was voided.`);
            }}
          />

          <Dialog open={voidBlockedOpen} onOpenChange={setVoidBlockedOpen}>
            <DialogContent size="sm">
              <DialogHeader title="This transaction cannot be voided yet" />
              <DialogBody className="space-y-3 text-sm leading-relaxed text-muted">
                <p>
                  {sale.reference} still holds <span className="font-medium text-charcoal">{formatPeso(refundable)}</span> in
                  payments. A transaction can only be voided once it holds no money.
                </p>
                <p>
                  If the money is going back to the customer, issue a refund. If a payment was entered by mistake, void that entry
                  in the payments list. Then void the transaction.
                </p>
              </DialogBody>
              <DialogFooter>
                <Button variant="ghost" onClick={() => setVoidBlockedOpen(false)}>
                  Close
                </Button>
                <Button
                  onClick={() => {
                    setVoidBlockedOpen(false);
                    setRefundOpen(true);
                  }}
                >
                  Issue refund
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </>
      ) : null}
    </>
  );
}

function SummaryRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <dt className="text-muted">{label}</dt>
      <dd className="tnum text-charcoal">{value}</dd>
    </div>
  );
}
