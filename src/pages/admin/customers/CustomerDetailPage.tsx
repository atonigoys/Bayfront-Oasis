import { CalendarPlus, Pencil, Plus, Trash2 } from "lucide-react";
import * as React from "react";
import { Link, useNavigate, useParams } from "react-router";
import { toast } from "sonner";
import { PageHeader } from "@/components/admin/PageHeader";
import { BookingStatusBadge, SaleStatusBadge } from "@/components/admin/StatusBadges";
import { Button } from "@/components/ui/button";
import { ConfirmDialog, Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader } from "@/components/ui/dialog";
import {
  Badge,
  Card,
  CardBody,
  CardHeader,
  DescriptionItem,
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
import { useAuth } from "@/features/auth/AuthProvider";
import { useCustomerBookings } from "@/features/bookings/api";
import { bookingKind } from "@/features/bookings/helpers";
import { CustomerFormDialog } from "@/features/customers/CustomerFormDialog";
import { deleteCustomerProfile, useCustomerSales, useCustomerSummary } from "@/features/customers/summaries";
import { saleCategoryLabels } from "@/lib/constants";
import { formatDate, formatDateTime, formatTimeRange, instantToISODate, relativeDay, timeAgo } from "@/lib/dates";
import { formatNumber, formatPeso, fromCentavos, toCentavos } from "@/lib/money";
import { invalidateFinancials } from "@/lib/query";
import { cn, plural } from "@/lib/utils";

const BACK = { to: "/admin/customers", label: "Customers" };

/** One figure in the summary strip at the top of the profile. */
function Figure({ label, children, note }: { label: string; children: React.ReactNode; note?: React.ReactNode }) {
  return (
    <div className="min-w-0 px-5 py-4">
      <dt className="text-[13px] text-muted">{label}</dt>
      <dd className="tnum mt-1 text-xl font-semibold leading-tight text-espresso">{children}</dd>
      {note ? <p className="mt-1 text-xs leading-snug text-faint">{note}</p> : null}
    </div>
  );
}

export default function CustomerDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { isAdmin } = useAuth();

  const summary = useCustomerSummary(id);
  const customer = summary.data ?? null;
  const bookings = useCustomerBookings(customer?.id);
  const sales = useCustomerSales(customer?.id);

  const [editOpen, setEditOpen] = React.useState(false);
  const [deleteOpen, setDeleteOpen] = React.useState(false);

  if (summary.isPending) {
    return (
      <>
        <PageHeader title="Customer" back={BACK} />
        <Card>
          <LoadingBlock label="Loading the customer" className="min-h-72" />
        </Card>
      </>
    );
  }

  if (summary.isError) {
    return (
      <>
        <PageHeader title="Customer" back={BACK} />
        <Card>
          <ErrorState error={summary.error} onRetry={() => void summary.refetch()} title="The customer could not be loaded" />
        </Card>
      </>
    );
  }

  if (!customer) {
    return (
      <>
        <PageHeader title="Customer not found" back={BACK} />
        <Card>
          <EmptyState
            title="This customer does not exist"
            description="The link may be wrong, or the profile may have been deleted."
            action={
              <Button asChild variant="outline">
                <Link to="/admin/customers">Go to customers</Link>
              </Button>
            }
          />
        </Card>
      </>
    );
  }

  const bookingRows = bookings.data?.rows ?? [];
  const saleRows = sales.data?.rows ?? [];
  const liveSales = saleRows.filter((sale) => !sale.voided_at);
  const hasRefunds = liveSales.some((sale) => Number(sale.amount_refunded) > 0);
  const salesComplete = sales.isSuccess && sales.data.total <= saleRows.length;
  const sums = liveSales.reduce(
    (acc, sale) => ({
      total: acc.total + toCentavos(sale.total),
      refunded: acc.refunded + toCentavos(sale.amount_refunded),
      paid: acc.paid + toCentavos(sale.amount_paid),
      balance: acc.balance + toCentavos(sale.balance_due),
    }),
    { total: 0, refunded: 0, paid: 0, balance: 0 },
  );
  // Sales and reservations (voided or cancelled included) keep the profile from being deleted.
  const historyCount = (bookings.data?.total ?? customer.bookings_count) + (sales.data?.total ?? customer.sales_count);
  const owes = Number(customer.outstanding_balance) > 0;

  return (
    <>
      <PageHeader
        title={customer.full_name}
        back={BACK}
        meta={
          <>
            {customer.is_returning ? <Badge tone="gold">Returning customer</Badge> : null}
            {customer.is_sample ? <SampleBadge /> : null}
          </>
        }
        description={<>Customer since {formatDate(instantToISODate(customer.created_at), "long")}.</>}
        actions={
          <>
            <Button asChild>
              <Link to={`/admin/reservations?new=1&customer=${customer.id}`}>
                <CalendarPlus aria-hidden />
                New reservation
              </Link>
            </Button>
            <Button asChild variant="outline">
              <Link to={`/admin/sales/new?customer=${customer.id}`}>
                <Plus aria-hidden />
                New transaction
              </Link>
            </Button>
            <Button variant="outline" onClick={() => setEditOpen(true)}>
              <Pencil aria-hidden />
              Edit
            </Button>
            {isAdmin ? (
              <Button variant="danger-outline" onClick={() => setDeleteOpen(true)}>
                <Trash2 aria-hidden />
                Delete
              </Button>
            ) : null}
          </>
        }
      />

      <Card className="mb-5 overflow-hidden">
        <dl className="grid grid-cols-2 divide-line max-lg:[&>*:nth-child(n+3)]:border-t max-lg:[&>*:nth-child(even)]:border-l lg:grid-cols-6 lg:divide-x [&>*]:border-line">
          <Figure label="Total spending" note="Sales, less refunds. Voided sales are not counted.">
            {formatPeso(customer.total_spent)}
          </Figure>
          <Figure label="Outstanding balance" note={owes ? "Still owed on their transactions" : "Nothing owed"}>
            {formatPeso(customer.outstanding_balance)}
          </Figure>
          <Figure label="Bookings">{formatNumber(customer.bookings_count)}</Figure>
          <Figure label="Transactions">{formatNumber(customer.sales_count)}</Figure>
          <Figure label="Last interaction" note={formatDateTime(customer.last_interaction_at)}>
            <span className="text-base">{timeAgo(customer.last_interaction_at)}</span>
          </Figure>
          <Figure
            label="Next booking"
            note={customer.next_booking_date ? relativeDay(customer.next_booking_date) : "No upcoming reservation"}
          >
            <span className="text-base">{customer.next_booking_date ? formatDate(customer.next_booking_date) : "—"}</span>
          </Figure>
        </dl>
      </Card>

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="min-w-0 space-y-5">
          <Card className="overflow-hidden">
            <CardHeader
              title="Booking history"
              description={
                bookings.isSuccess && bookings.data.total > bookingRows.length
                  ? `Showing the latest ${bookingRows.length.toLocaleString("en-PH")} of ${bookings.data.total.toLocaleString("en-PH")} reservations.`
                  : "Reservations made for this customer, latest date first."
              }
              className="pb-4"
            />
            {bookings.isPending ? (
              <LoadingBlock label="Loading reservations" className="min-h-24" />
            ) : bookings.isError ? (
              <ErrorState error={bookings.error} onRetry={() => void bookings.refetch()} title="Reservations could not be loaded" />
            ) : bookingRows.length === 0 ? (
              <EmptyState
                title="No reservations yet"
                description="Reservations for this customer will be listed here."
                className="py-8"
                action={
                  <Button asChild variant="outline" size="sm">
                    <Link to={`/admin/reservations?new=1&customer=${customer.id}`}>New reservation</Link>
                  </Button>
                }
              />
            ) : (
              <Table>
                <THead>
                  <tr>
                    <TH>Reference</TH>
                    <TH>Date and time</TH>
                    <TH>Type</TH>
                    <TH numeric>Guests</TH>
                    <TH>Status</TH>
                    <TH numeric>Quoted total</TH>
                    <TH numeric>Received</TH>
                  </tr>
                </THead>
                <tbody>
                  {bookingRows.map((row) => (
                    <TR key={row.id} interactive onClick={() => navigate(`/admin/reservations/${row.id}`)}>
                      <TD className="whitespace-nowrap">
                        <Link
                          to={`/admin/reservations/${row.id}`}
                          onClick={(e) => e.stopPropagation()}
                          className="tnum font-medium text-charcoal hover:underline"
                        >
                          {row.reference}
                        </Link>
                        {row.is_sample ? <SampleBadge className="ml-2" /> : null}
                      </TD>
                      <TD className="whitespace-nowrap">
                        <span className="tnum block">{formatDate(row.event_date)}</span>
                        <span className="tnum block text-xs text-muted">{formatTimeRange(row.start_time, row.end_time)}</span>
                      </TD>
                      <TD>{bookingKind(row)}</TD>
                      <TD numeric>{formatNumber(row.guest_count)}</TD>
                      <TD>
                        <BookingStatusBadge status={row.status} />
                      </TD>
                      <TD numeric>{formatPeso(row.quoted_total)}</TD>
                      <TD numeric className={cn(Number(row.amount_paid) === 0 && "text-faint")}>
                        {formatPeso(row.amount_paid)}
                      </TD>
                    </TR>
                  ))}
                </tbody>
              </Table>
            )}
          </Card>

          <Card className="overflow-hidden">
            <CardHeader
              title="Transaction history"
              description={
                sales.isSuccess && sales.data.total > saleRows.length
                  ? `Showing the latest ${saleRows.length.toLocaleString("en-PH")} of ${sales.data.total.toLocaleString("en-PH")} transactions.`
                  : "Sales recorded for this customer, newest first."
              }
              className="pb-4"
            />
            {sales.isPending ? (
              <LoadingBlock label="Loading transactions" className="min-h-24" />
            ) : sales.isError ? (
              <ErrorState error={sales.error} onRetry={() => void sales.refetch()} title="Transactions could not be loaded" />
            ) : saleRows.length === 0 ? (
              <EmptyState
                title="No transactions yet"
                description="Sales recorded for this customer will be listed here."
                className="py-8"
                action={
                  <Button asChild variant="outline" size="sm">
                    <Link to={`/admin/sales/new?customer=${customer.id}`}>New transaction</Link>
                  </Button>
                }
              />
            ) : (
              <Table>
                <THead>
                  <tr>
                    <TH>Reference</TH>
                    <TH>Date</TH>
                    <TH>Category</TH>
                    <TH>Status</TH>
                    <TH numeric>Total</TH>
                    {hasRefunds ? <TH numeric>Refunded</TH> : null}
                    <TH numeric>Paid</TH>
                    <TH numeric>Balance</TH>
                  </tr>
                </THead>
                <tbody>
                  {saleRows.map((sale) => {
                    const voided = Boolean(sale.voided_at);
                    return (
                      <TR
                        key={sale.id}
                        interactive
                        onClick={() => navigate(`/admin/sales/${sale.id}`)}
                        className={cn(voided && "text-faint")}
                      >
                        <TD className="whitespace-nowrap">
                          <Link
                            to={`/admin/sales/${sale.id}`}
                            onClick={(e) => e.stopPropagation()}
                            className={cn("tnum font-medium hover:underline", voided ? "text-faint line-through" : "text-charcoal")}
                          >
                            {sale.reference}
                          </Link>
                          {sale.is_sample ? <SampleBadge className="ml-2" /> : null}
                        </TD>
                        <TD className="tnum whitespace-nowrap">{formatDate(sale.sale_date)}</TD>
                        <TD>{saleCategoryLabels[sale.category]}</TD>
                        <TD>
                          <SaleStatusBadge sale={sale} />
                        </TD>
                        <TD numeric className={cn(voided && "text-faint line-through")}>
                          {formatPeso(sale.total)}
                        </TD>
                        {hasRefunds ? (
                          <TD numeric className={cn((voided || Number(sale.amount_refunded) === 0) && "text-faint")}>
                            {formatPeso(sale.amount_refunded)}
                          </TD>
                        ) : null}
                        <TD numeric className={cn(voided && "text-faint")}>
                          {formatPeso(sale.amount_paid)}
                        </TD>
                        <TD numeric className={cn((voided || Number(sale.balance_due) === 0) && "text-faint")}>
                          {formatPeso(sale.balance_due)}
                        </TD>
                      </TR>
                    );
                  })}
                </tbody>
                {salesComplete ? (
                  <TFoot>
                    <tr>
                      <TD colSpan={4}>
                        {plural(liveSales.length, "transaction")}
                        {liveSales.length < saleRows.length ? ", voided excluded" : ""}
                      </TD>
                      <TD numeric>{formatPeso(fromCentavos(sums.total))}</TD>
                      {hasRefunds ? <TD numeric>{formatPeso(fromCentavos(sums.refunded))}</TD> : null}
                      <TD numeric>{formatPeso(fromCentavos(sums.paid))}</TD>
                      <TD numeric>{formatPeso(fromCentavos(sums.balance))}</TD>
                    </tr>
                  </TFoot>
                ) : null}
              </Table>
            )}
            {salesComplete && saleRows.length > 0 && hasRefunds ? (
              <p className="border-t border-line px-5 py-3 text-xs text-muted">
                Total spending is the total less refunds: {formatPeso(fromCentavos(sums.total))} −{" "}
                {formatPeso(fromCentavos(sums.refunded))} = {formatPeso(fromCentavos(sums.total - sums.refunded))}.
              </p>
            ) : null}
          </Card>
        </div>

        <Card>
          <CardHeader
            title="Profile"
            action={
              <Button variant="ghost" size="sm" onClick={() => setEditOpen(true)}>
                <Pencil aria-hidden />
                Edit
              </Button>
            }
          />
          <CardBody>
            <dl className="space-y-4">
              <DescriptionItem label="Contact number">
                {customer.phone ? (
                  <a href={`tel:${customer.phone.replace(/[^\d+]/g, "")}`} className="tnum text-gold-deep underline-offset-4 hover:underline">
                    {customer.phone}
                  </a>
                ) : (
                  <span className="text-faint">Not given</span>
                )}
              </DescriptionItem>
              <DescriptionItem label="Email">
                {customer.email ? (
                  <a href={`mailto:${customer.email}`} className="text-gold-deep underline-offset-4 hover:underline">
                    {customer.email}
                  </a>
                ) : (
                  <span className="text-faint">Not given</span>
                )}
              </DescriptionItem>
              <DescriptionItem label="Address">
                {customer.address ? <span className="whitespace-pre-line">{customer.address}</span> : <span className="text-faint">Not given</span>}
              </DescriptionItem>
              <DescriptionItem label="Notes">
                {customer.notes ? (
                  <span className="whitespace-pre-line leading-relaxed">{customer.notes}</span>
                ) : (
                  <span className="text-faint">No notes. Use Edit to add preferences or reminders.</span>
                )}
              </DescriptionItem>
              <DescriptionItem label="Profile last updated">
                <span className="tnum">{formatDateTime(customer.updated_at)}</span>
              </DescriptionItem>
            </dl>
          </CardBody>
        </Card>
      </div>

      <CustomerFormDialog open={editOpen} onOpenChange={setEditOpen} customer={customer} />

      {historyCount > 0 ? (
        <Dialog open={deleteOpen} onOpenChange={setDeleteOpen}>
          <DialogContent size="sm">
            <DialogHeader title="This customer cannot be deleted" />
            <DialogBody>
              <p className="text-sm leading-relaxed text-muted">
                <span className="font-medium text-charcoal">{customer.full_name}</span> has {plural(historyCount, "reservation or transaction", "reservations and transactions")}{" "}
                on record, including any that were cancelled or voided. Those records must stay traceable to a customer,
                so the profile is kept. You can still edit the profile's details.
              </p>
            </DialogBody>
            <DialogFooter>
              <Button onClick={() => setDeleteOpen(false)}>Close</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      ) : (
        <ConfirmDialog
          open={deleteOpen}
          onOpenChange={setDeleteOpen}
          title="Delete this customer?"
          description={
            <>
              <span className="font-medium text-charcoal">{customer.full_name}</span> has no reservations or
              transactions. The profile and its notes will be removed permanently. This cannot be undone.
            </>
          }
          confirmLabel="Delete customer"
          tone="danger"
          onConfirm={async () => {
            await deleteCustomerProfile(customer.id);
            toast.success(`${customer.full_name} was deleted.`);
            navigate("/admin/customers", { replace: true });
            void invalidateFinancials();
          }}
        />
      )}
    </>
  );
}
