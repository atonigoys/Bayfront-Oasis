import { useMutation, useQuery } from "@tanstack/react-query";
import { Plus, Trash2 } from "lucide-react";
import * as React from "react";
import { Link, useBlocker, useNavigate, useParams, useSearchParams } from "react-router";
import { toast } from "sonner";
import { PageHeader } from "@/components/admin/PageHeader";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { Card, CardBody, CardHeader, EmptyState, ErrorState, LoadingBlock, SampleBadge } from "@/components/ui/display";
import { Field, FormError } from "@/components/ui/field";
import { Input, MoneyInput, Select, Textarea } from "@/components/ui/input";
import { type CustomerLite, fetchCustomer } from "@/features/customers/api";
import { CustomerPicker } from "@/features/customers/CustomerPicker";
import { isUuid, type SaleDetail, saveSale, useSale } from "@/features/sales/api";
import {
  fingerprint,
  type FormErrors,
  type FormState,
  initialState,
  type LineDraft,
  type LineField,
  MAX_LINES,
  newKey,
  parseQuantity,
  quantityText,
  validate,
} from "@/features/sales/form";
import { MenuPickerDialog, PackagePickerDialog } from "@/features/sales/ItemPickers";
import { saleCategories, saleCategoryLabels } from "@/lib/constants";
import { formatDate, todayInManila } from "@/lib/dates";
import { getErrorMessage } from "@/lib/errors";
import { type DiscountType, formatPeso, lineTotal, parseAmount, saleTotals, toCentavos } from "@/lib/money";
import { invalidateFinancials, qk } from "@/lib/query";
import { cn } from "@/lib/utils";
import type { EventPackage, Product, SaleCategory } from "@/types/domain";

// ---------------------------------------------------------------------------
// Page: loads what the form needs, then mounts it once
// ---------------------------------------------------------------------------

export default function SaleFormPage() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const editing = Boolean(id);

  // Editing starts from a fresh read, never a cached copy that someone else may have changed since.
  const sale = useSale(id, { fresh: true });
  // Once the form is open it stays open: a later background refresh that fails must not discard typing.
  const [readyFor, setReadyFor] = React.useState<string | null>(null);
  const freshlyLoaded = sale.isSuccess && sale.isFetchedAfterMount && !sale.isFetching && !sale.isRefetchError;
  React.useEffect(() => {
    if (id && freshlyLoaded) setReadyFor(id);
  }, [id, freshlyLoaded]);
  const ready = Boolean(id) && readyFor === id;
  // If the page is reused for another transaction whose cached copy is still fresh, ask for it again.
  const needsFreshRead = Boolean(id) && !ready && sale.isSuccess && !sale.isFetching && !sale.isFetchedAfterMount;
  const refetchSale = sale.refetch;
  React.useEffect(() => {
    if (needsFreshRead) void refetchSale();
  }, [needsFreshRead, refetchSale]);

  const presetCustomerId = !editing && isUuid(params.get("customer")) ? (params.get("customer") as string) : null;
  const presetCustomer = useQuery({
    queryKey: [...qk.customers, "detail", presetCustomerId],
    queryFn: () => fetchCustomer(presetCustomerId as string),
    enabled: Boolean(presetCustomerId),
    retry: false,
  });

  if (editing) {
    if (!ready) {
      if (sale.isError || sale.isRefetchError) {
        return <ErrorState error={sale.error} onRetry={() => void sale.refetch()} title="The transaction could not be loaded" />;
      }
      return <LoadingBlock className="min-h-[50vh]" label="Loading the transaction" />;
    }
    if (!sale.data) {
      return (
        <>
          <PageHeader title="Transaction not found" back={{ to: "/admin/sales", label: "Sales" }} />
          <Card>
            <EmptyState
              title="There is no transaction at this address"
              description="It may have been opened from an old link."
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
    if (sale.data.voided_at) {
      return (
        <>
          <PageHeader title={`Edit ${sale.data.reference}`} back={{ to: `/admin/sales/${sale.data.id}`, label: sale.data.reference }} />
          <Card>
            <EmptyState
              title="A voided transaction cannot be edited"
              description="It stays on record as it was when it was voided. To correct it, record a new transaction."
              action={
                <>
                  <Button asChild variant="outline">
                    <Link to={`/admin/sales/${sale.data.id}`}>View the transaction</Link>
                  </Button>
                  <Button asChild>
                    <Link to="/admin/sales/new">New transaction</Link>
                  </Button>
                </>
              }
            />
          </Card>
        </>
      );
    }
    return <SaleForm key={sale.data.id} sale={sale.data} presetCustomer={null} presetCustomerMissing={false} />;
  }

  if (presetCustomerId && presetCustomer.isPending) {
    return <LoadingBlock className="min-h-[50vh]" label="Loading the customer" />;
  }

  const customer = presetCustomer.data
    ? {
        id: presetCustomer.data.id,
        full_name: presetCustomer.data.full_name,
        phone: presetCustomer.data.phone,
        email: presetCustomer.data.email,
        is_sample: presetCustomer.data.is_sample,
      }
    : null;

  return (
    <SaleForm
      key={`new-${customer?.id ?? "none"}`}
      sale={null}
      presetCustomer={customer}
      presetCustomerMissing={Boolean(presetCustomerId) && presetCustomer.isError}
    />
  );
}

// ---------------------------------------------------------------------------
// The form
// ---------------------------------------------------------------------------

function SaleForm({
  sale,
  presetCustomer,
  presetCustomerMissing,
}: {
  sale: SaleDetail | null;
  presetCustomer: CustomerLite | null;
  presetCustomerMissing: boolean;
}) {
  const navigate = useNavigate();
  const formRef = React.useRef<HTMLFormElement>(null);
  const [initial] = React.useState(() => initialState(sale, presetCustomer));
  const [state, setState] = React.useState<FormState>(initial);
  const [attempted, setAttempted] = React.useState(false);
  const [formError, setFormError] = React.useState<string | null>(null);
  const [menuOpen, setMenuOpen] = React.useState(false);
  const [packagesOpen, setPackagesOpen] = React.useState(false);
  const [pendingFocus, setPendingFocus] = React.useState<{ key: string; field: LineField } | null>(null);
  const [action, setAction] = React.useState<"save" | "pay" | null>(null);
  const categoryTouched = React.useRef(Boolean(sale));
  const allowLeave = React.useRef(false);

  const today = todayInManila();
  const backTo = sale ? `/admin/sales/${sale.id}` : "/admin/sales";

  const checked = React.useMemo(() => validate(state, sale), [state, sale]);
  const errors: FormErrors = attempted ? checked.errors : { line: {} };

  // Live figures. Lines that are not yet valid numbers count as zero.
  const discountNumber = state.discountType === "none" ? 0 : Math.max(parseAmount(state.discountValue) ?? 0, 0);
  const totals = saleTotals(
    state.lines.map((l) => ({ quantity: parseQuantity(l.quantity) ?? 0, unit_price: Math.max(parseAmount(l.unit_price) ?? 0, 0) })),
    state.discountType,
    discountNumber,
  );
  const alreadyPaid = sale?.amount_paid ?? 0;
  const balanceAfter = Math.max(toCentavos(totals.total) - toCentavos(alreadyPaid), 0) / 100;
  const discountCapped =
    state.discountType === "amount" && toCentavos(discountNumber) > toCentavos(totals.subtotal) && totals.subtotal > 0;

  const menuQuantities = React.useMemo(() => {
    const byProduct: Record<string, number> = {};
    for (const line of state.lines) {
      if (!line.product_id) continue;
      byProduct[line.product_id] = (byProduct[line.product_id] ?? 0) + (parseQuantity(line.quantity) ?? 0);
    }
    return byProduct;
  }, [state.lines]);

  // --- Leaving with unsaved changes -----------------------------------------
  const dirty = fingerprint(state) !== fingerprint(initial);
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      dirty && !allowLeave.current && currentLocation.pathname !== nextLocation.pathname,
  );
  React.useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      if (allowLeave.current) return;
      event.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  // --- Editing lines ----------------------------------------------------------
  function patch(changes: Partial<FormState>) {
    setState((prev) => ({ ...prev, ...changes }));
  }

  function updateLine(key: string, changes: Partial<LineDraft>) {
    setState((prev) => ({ ...prev, lines: prev.lines.map((l) => (l.key === key ? { ...l, ...changes } : l)) }));
  }

  function removeLine(key: string) {
    setState((prev) => ({ ...prev, lines: prev.lines.filter((l) => l.key !== key) }));
  }

  function addCustomLine() {
    if (state.lines.length >= MAX_LINES) return;
    const key = newKey();
    setState((prev) => ({
      ...prev,
      lines: [
        ...prev.lines,
        { key, id: null, product_id: null, package_id: null, description: "", quantity: "1", unit_price: "", hint: null },
      ],
    }));
    setPendingFocus({ key, field: "description" });
  }

  function addProduct(product: Product) {
    setState((prev) => {
      const index = prev.lines.findIndex(
        (l) =>
          l.product_id === product.id &&
          l.description.trim() === product.name &&
          parseAmount(l.unit_price) === Number(product.price) &&
          parseQuantity(l.quantity) !== null,
      );
      if (index >= 0) {
        const lines = [...prev.lines];
        const current = parseQuantity(lines[index].quantity) ?? 0;
        lines[index] = { ...lines[index], quantity: quantityText(current + 1) };
        return { ...prev, lines };
      }
      if (prev.lines.length >= MAX_LINES) return prev;
      return {
        ...prev,
        lines: [
          ...prev.lines,
          {
            key: newKey(),
            id: null,
            product_id: product.id,
            package_id: null,
            description: product.name,
            quantity: "1",
            unit_price: Number(product.price).toFixed(2),
            hint: "Menu item",
          },
        ],
      };
    });
  }

  function addPackage(pkg: EventPackage, eventTypeName: string | null) {
    if (state.lines.length >= MAX_LINES) return;
    const key = newKey();
    const perGuest = pkg.price_basis === "per_guest";
    setState((prev) => ({
      ...prev,
      // An event package on a new transaction almost always means an event sale.
      category: !categoryTouched.current && prev.lines.length === 0 ? "event" : prev.category,
      lines: [
        ...prev.lines,
        {
          key,
          id: null,
          product_id: null,
          package_id: pkg.id,
          description: `${pkg.name}${eventTypeName ? ` (${eventTypeName})` : ""}`.slice(0, 300),
          quantity: "1",
          unit_price: pkg.price === null ? "" : Number(pkg.price).toFixed(2),
          hint:
            pkg.price === null
              ? "Event package · no set price, enter the agreed price"
              : perGuest
                ? "Event package · priced per guest, enter the number of guests as the quantity"
                : "Event package",
        },
      ],
    }));
    setPendingFocus({ key, field: pkg.price === null ? "unit_price" : perGuest ? "quantity" : "description" });
  }

  // --- Saving -------------------------------------------------------------------
  const save = useMutation({ mutationFn: saveSale });

  async function submit(andPay: boolean) {
    if (save.isPending) return;
    setAttempted(true);
    if (!checked.valid || !checked.input) {
      setFormError("Some details need attention before this can be saved.");
      requestAnimationFrame(() => {
        const target = formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"], [data-error-anchor]');
        target?.scrollIntoView({ block: "center", behavior: "smooth" });
        target?.focus({ preventScroll: true });
      });
      return;
    }
    setFormError(null);
    setAction(andPay ? "pay" : "save");
    try {
      const id = await save.mutateAsync(checked.input);
      await invalidateFinancials();
      toast.success(sale ? `${sale.reference} was updated.` : "The transaction was recorded.");
      allowLeave.current = true;
      navigate(`/admin/sales/${id}${andPay ? "?pay=1" : ""}`);
    } catch (e) {
      setFormError(getErrorMessage(e));
    } finally {
      setAction(null);
    }
  }

  const lastLineKey = state.lines[state.lines.length - 1]?.key;

  return (
    <>
      <PageHeader
        title={sale ? `Edit ${sale.reference}` : "New transaction"}
        description={
          sale
            ? "Change the items, discount or details. Payments already recorded are kept."
            : "Record what was sold. The reference number is assigned when you save."
        }
        back={sale ? { to: backTo, label: sale.reference } : { to: "/admin/sales", label: "Sales" }}
        meta={sale?.is_sample ? <SampleBadge /> : null}
      />

      <form
        ref={formRef}
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void submit(false);
        }}
        onKeyDown={(e) => {
          // Enter in a single-line field must not save the whole transaction by accident.
          // (Fields in pop-ups opened from the form, such as "new customer", keep their own behaviour.)
          if (
            e.key === "Enter" &&
            e.target instanceof HTMLInputElement &&
            e.target.type !== "checkbox" &&
            e.currentTarget.contains(e.target)
          ) {
            e.preventDefault();
          }
        }}
        className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start"
      >
        <div className="min-w-0 space-y-6">
          <Card>
            <CardHeader title="Details" />
            <CardBody className="grid gap-4 sm:grid-cols-2">
              <Field
                label="Customer"
                className="sm:col-span-2"
                hint={
                  presetCustomerMissing
                    ? "The customer in the link could not be found. Choose one here, or leave it as a walk-in."
                    : "Leave empty for a walk-in sale."
                }
              >
                {(p) => (
                  <CustomerPicker
                    {...p}
                    value={state.customer}
                    onChange={(customer) => patch({ customer })}
                    noneLabel="Walk-in, no customer record"
                  />
                )}
              </Field>
              <Field label="Category">
                {(p) => (
                  <Select
                    {...p}
                    value={state.category}
                    onChange={(e) => {
                      categoryTouched.current = true;
                      patch({ category: e.target.value as SaleCategory });
                    }}
                  >
                    {saleCategories.map((c) => (
                      <option key={c} value={c}>
                        {saleCategoryLabels[c]}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
              <Field label="Transaction date" error={errors.saleDate}>
                {(p) => (
                  <Input {...p} type="date" value={state.saleDate} max={today} onChange={(e) => patch({ saleDate: e.target.value })} />
                )}
              </Field>
              {sale?.booking ? (
                <p className="text-[13px] leading-snug text-muted sm:col-span-2">
                  Created from reservation{" "}
                  <Link to={`/admin/reservations/${sale.booking.id}`} className="font-medium text-gold-deep underline-offset-4 hover:underline">
                    {sale.booking.reference}
                  </Link>{" "}
                  for {formatDate(sale.booking.event_date)}.
                </p>
              ) : null}
            </CardBody>
          </Card>

          <Card>
            <CardHeader
              title="Items"
              description="Products and services on this transaction. Amounts are worked out as you type."
            />
            <CardBody className="pt-3">
              {state.lines.length === 0 ? (
                <p
                  className={cn(
                    "rounded-sm border border-dashed px-4 py-6 text-center text-sm",
                    errors.lines ? "border-danger/50 text-danger" : "border-line-strong text-muted",
                  )}
                  data-error-anchor={errors.lines ? "" : undefined}
                  tabIndex={errors.lines ? -1 : undefined}
                  role={errors.lines ? "alert" : undefined}
                >
                  {errors.lines ?? "No items yet. Add from the menu, add an event package, or add a custom line."}
                </p>
              ) : (
                <>
                  <div className={cn(lineGrid, "hidden border-b border-line-strong pb-2 text-xs font-medium text-muted sm:grid")} aria-hidden>
                    <span>Description</span>
                    <span className="text-right">Qty</span>
                    <span className="text-right">Unit price</span>
                    <span className="text-right">Amount</span>
                    <span />
                  </div>
                  <ul>
                    {state.lines.map((line, index) => (
                      <LineRow
                        key={line.key}
                        line={line}
                        index={index}
                        errors={errors.line[line.key]}
                        focusField={pendingFocus?.key === line.key ? pendingFocus.field : undefined}
                        onChange={(changes) => updateLine(line.key, changes)}
                        onRemove={() => removeLine(line.key)}
                        onEnterAtEnd={line.key === lastLineKey ? addCustomLine : undefined}
                      />
                    ))}
                  </ul>
                  {errors.lines ? (
                    <p role="alert" className="mt-3 text-[13px] text-danger">
                      {errors.lines}
                    </p>
                  ) : null}
                </>
              )}

              <div className="mt-4 flex flex-wrap gap-2">
                <Button variant="outline" onClick={() => setMenuOpen(true)}>
                  <Plus aria-hidden />
                  Add from menu
                </Button>
                <Button variant="outline" onClick={() => setPackagesOpen(true)} disabled={state.lines.length >= MAX_LINES}>
                  <Plus aria-hidden />
                  Add event package
                </Button>
                <Button variant="outline" onClick={addCustomLine} disabled={state.lines.length >= MAX_LINES}>
                  <Plus aria-hidden />
                  Add custom line
                </Button>
              </div>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Discount and notes" />
            <CardBody className="grid gap-4 sm:grid-cols-2">
              <Field label="Discount">
                {(p) => (
                  <Select
                    {...p}
                    value={state.discountType}
                    onChange={(e) => patch({ discountType: e.target.value as DiscountType, discountValue: "" })}
                  >
                    <option value="none">No discount</option>
                    <option value="amount">Fixed amount (₱)</option>
                    <option value="percent">Percentage (%)</option>
                  </Select>
                )}
              </Field>
              {state.discountType === "amount" ? (
                <Field
                  label="Discount amount"
                  error={errors.discount}
                  hint={discountCapped ? `Capped at the subtotal of ${formatPeso(totals.subtotal)}.` : undefined}
                >
                  {(p) => <MoneyInput {...p} value={state.discountValue} onChange={(e) => patch({ discountValue: e.target.value })} />}
                </Field>
              ) : state.discountType === "percent" ? (
                <Field label="Discount percentage" error={errors.discount} hint="Applied to the subtotal.">
                  {(p) => (
                    <span className="relative block">
                      <Input
                        {...p}
                        inputMode="decimal"
                        autoComplete="off"
                        className="tnum pr-8 text-right"
                        value={state.discountValue}
                        onChange={(e) => patch({ discountValue: e.target.value })}
                      />
                      <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-muted" aria-hidden>
                        %
                      </span>
                    </span>
                  )}
                </Field>
              ) : (
                <div className="hidden sm:block" aria-hidden />
              )}
              <Field label="Notes" optional className="sm:col-span-2" hint="Shown on the transaction page, not on the receipt.">
                {(p) => <Textarea {...p} rows={3} maxLength={1000} value={state.notes} onChange={(e) => patch({ notes: e.target.value })} />}
              </Field>
            </CardBody>
          </Card>
        </div>

        <aside className="lg:sticky lg:top-20">
          <Card>
            <CardHeader title="Summary" />
            <CardBody className="space-y-4 pt-3">
              <dl className="space-y-2 text-sm">
                <SummaryRow label="Subtotal" value={formatPeso(totals.subtotal)} />
                {state.discountType !== "none" ? (
                  <SummaryRow
                    label={
                      state.discountType === "percent" && discountNumber > 0 ? `Discount (${Math.min(discountNumber, 100)}%)` : "Discount"
                    }
                    value={totals.discountAmount > 0 ? `−${formatPeso(totals.discountAmount)}` : formatPeso(0)}
                  />
                ) : null}
                <div className="flex items-baseline justify-between gap-4 border-t border-line-strong pt-3">
                  <dt className="font-medium text-charcoal">Total</dt>
                  <dd className="tnum text-2xl font-semibold text-espresso">{formatPeso(totals.total)}</dd>
                </div>
                {sale ? (
                  <>
                    <SummaryRow label="Already collected" value={formatPeso(alreadyPaid)} />
                    <SummaryRow label="Balance after saving" value={formatPeso(balanceAfter)} strong />
                  </>
                ) : null}
              </dl>

              {errors.total ? (
                <p role="alert" tabIndex={-1} data-error-anchor="" className="text-[13px] leading-snug text-danger">
                  {errors.total}
                </p>
              ) : null}
              <FormError message={formError} />

              <div className="flex flex-col gap-2">
                <Button type="submit" size="lg" loading={action === "save"} disabled={save.isPending}>
                  {sale ? "Save changes" : "Save transaction"}
                </Button>
                {balanceAfter > 0 ? (
                  <Button variant="outline" size="lg" onClick={() => void submit(true)} loading={action === "pay"} disabled={save.isPending}>
                    Save and record payment
                  </Button>
                ) : null}
                <Button asChild variant="ghost">
                  <Link to={backTo}>Cancel</Link>
                </Button>
              </div>
            </CardBody>
          </Card>
        </aside>
      </form>

      <MenuPickerDialog open={menuOpen} onOpenChange={setMenuOpen} onAdd={addProduct} quantities={menuQuantities} />
      <PackagePickerDialog open={packagesOpen} onOpenChange={setPackagesOpen} onAdd={addPackage} />

      <ConfirmDialog
        open={blocker.state === "blocked"}
        onOpenChange={(open) => {
          if (!open && blocker.state === "blocked" && !allowLeave.current) blocker.reset();
        }}
        title="Leave without saving?"
        description={
          sale
            ? `The changes to ${sale.reference} have not been saved.`
            : "This transaction has not been saved. Leaving now discards it."
        }
        confirmLabel="Leave"
        cancelLabel="Keep editing"
        tone="danger"
        onConfirm={() => {
          if (blocker.state !== "blocked") return;
          allowLeave.current = true;
          blocker.proceed();
        }}
      />
    </>
  );
}

function SummaryRow({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <dt className={cn(strong ? "font-medium text-charcoal" : "text-muted")}>{label}</dt>
      <dd className={cn("tnum", strong ? "font-semibold text-charcoal" : "text-charcoal")}>{value}</dd>
    </div>
  );
}

// ---------------------------------------------------------------------------
// One line item
// ---------------------------------------------------------------------------

/**
 * Phones: the description and the remove button share the first row; quantity,
 * price and amount sit beneath. From tablet width up it is a single row.
 */
const lineGrid =
  "grid grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)_minmax(0,1fr)_2.25rem] gap-x-2 sm:grid-cols-[minmax(0,1fr)_5.5rem_9.5rem_8.5rem_2.25rem] sm:gap-x-3";

function LineRow({
  line,
  index,
  errors,
  focusField,
  onChange,
  onRemove,
  onEnterAtEnd,
}: {
  line: LineDraft;
  index: number;
  errors: Partial<Record<LineField, string>> | undefined;
  focusField: LineField | undefined;
  onChange: (changes: Partial<LineDraft>) => void;
  onRemove: () => void;
  /** Set on the last line: Enter in its price field starts a new line. */
  onEnterAtEnd: (() => void) | undefined;
}) {
  const baseId = React.useId();
  const descriptionRef = React.useRef<HTMLInputElement>(null);
  const quantityRef = React.useRef<HTMLInputElement>(null);
  const priceRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    if (!focusField) return;
    const target = focusField === "description" ? descriptionRef : focusField === "quantity" ? quantityRef : priceRef;
    target.current?.focus();
    target.current?.select();
  }, [focusField]);

  const quantity = parseQuantity(line.quantity);
  const unitPrice = parseAmount(line.unit_price);
  const amount = quantity !== null && unitPrice !== null && unitPrice >= 0 && line.unit_price.trim() !== "" ? lineTotal(quantity, unitPrice) : null;
  const message = errors?.description ?? errors?.quantity ?? errors?.unit_price ?? null;
  const messageId = `${baseId}-message`;
  const number = index + 1;
  const labelClass = "mb-1 block text-xs text-muted sm:sr-only";

  /** Enter moves on to the next field of the line instead of submitting the form. */
  function advance(event: React.KeyboardEvent<HTMLInputElement>, next: React.RefObject<HTMLInputElement | null> | null) {
    if (event.key !== "Enter") return;
    event.preventDefault();
    if (next) {
      next.current?.focus();
      next.current?.select();
    } else {
      onEnterAtEnd?.();
    }
  }

  return (
    <li className={cn(lineGrid, "items-start gap-y-2 border-b border-line py-3")}>
      <div className="col-span-3 col-start-1 row-start-1 min-w-0 sm:col-span-1">
        <label htmlFor={`${baseId}-description`} className={labelClass}>
          Item {number} description
        </label>
        <Input
          ref={descriptionRef}
          id={`${baseId}-description`}
          value={line.description}
          maxLength={300}
          autoComplete="off"
          placeholder="What was sold"
          aria-invalid={errors?.description ? true : undefined}
          aria-describedby={message ? messageId : undefined}
          onChange={(e) => onChange({ description: e.target.value })}
          onKeyDown={(e) => advance(e, quantityRef)}
        />
        {line.hint ? <p className="mt-1 text-xs leading-snug text-faint">{line.hint}</p> : null}
      </div>

      <div className="col-start-4 row-start-1 flex justify-end pt-5 sm:col-start-5 sm:pt-0">
        <Button variant="ghost" size="icon-sm" className="mt-1" onClick={onRemove} aria-label={`Remove item ${number}${line.description ? `, ${line.description}` : ""}`}>
          <Trash2 aria-hidden />
        </Button>
      </div>

      <div className="col-start-1 row-start-2 sm:col-start-2 sm:row-start-1">
        <label htmlFor={`${baseId}-quantity`} className={labelClass}>
          Qty
        </label>
        <Input
          ref={quantityRef}
          id={`${baseId}-quantity`}
          value={line.quantity}
          inputMode="decimal"
          autoComplete="off"
          className="tnum px-2 text-right"
          aria-label={`Item ${number} quantity`}
          aria-invalid={errors?.quantity ? true : undefined}
          aria-describedby={message ? messageId : undefined}
          onChange={(e) => onChange({ quantity: e.target.value })}
          onKeyDown={(e) => advance(e, priceRef)}
        />
      </div>

      <div className="col-start-2 row-start-2 sm:col-start-3 sm:row-start-1">
        <label htmlFor={`${baseId}-price`} className={labelClass}>
          Unit price
        </label>
        <MoneyInput
          ref={priceRef}
          id={`${baseId}-price`}
          value={line.unit_price}
          aria-label={`Item ${number} unit price`}
          aria-invalid={errors?.unit_price ? true : undefined}
          aria-describedby={message ? messageId : undefined}
          onChange={(e) => onChange({ unit_price: e.target.value })}
          onKeyDown={(e) => advance(e, null)}
        />
      </div>

      <div className="col-span-2 col-start-3 row-start-2 text-right sm:col-span-1 sm:col-start-4 sm:row-start-1">
        <span className={labelClass}>Amount</span>
        <output
          className={cn("tnum flex h-10 items-center justify-end text-sm font-medium", amount === null ? "text-faint" : "text-charcoal")}
          aria-label={`Item ${number} amount`}
        >
          {amount === null ? "—" : formatPeso(amount)}
        </output>
      </div>

      {message ? (
        <p id={messageId} role="alert" className="col-span-full text-[13px] leading-snug text-danger">
          {message}
        </p>
      ) : null}
    </li>
  );
}
