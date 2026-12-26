import { useMutation, useQuery } from "@tanstack/react-query";
import { TriangleAlert } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Sheet, SheetBody, SheetContent, SheetFooter, SheetHeader } from "@/components/ui/dialog";
import { Field, FormError, FormSection } from "@/components/ui/field";
import { Input, MoneyInput, Select, Textarea } from "@/components/ui/input";
import { TimeSelect } from "@/components/ui/time-select";
import { useEventPackages, useEventTypes } from "@/features/content/api";
import { type CustomerLite, fetchCustomer } from "@/features/customers/api";
import { CustomerPicker } from "@/features/customers/CustomerPicker";
import { bookingSourceLabels, EXCLUSIVE_EVENT_GUESTS, priceBasisLabels, reservationTypeLabels } from "@/lib/constants";
import { formatDate, isISODate, todayInManila } from "@/lib/dates";
import { getErrorMessage } from "@/lib/errors";
import { formatPeso, parseAmount } from "@/lib/money";
import { invalidateFinancials, qk } from "@/lib/query";
import { blankToNull, cn } from "@/lib/utils";
import type { BookingSource, EventPackage, ReservationType } from "@/types/domain";
import {
  type BookingDetail,
  type BookingInput,
  createBooking,
  isUuid,
  type SavedBooking,
  updateBooking,
} from "./api";
import { capacityText, capacityWarning, packageQuote } from "./helpers";

interface BookingFormSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Edit this reservation. Leave out to create a new one. */
  booking?: BookingDetail | null;
  /** New reservation only: start with this customer selected. */
  initialCustomerId?: string | null;
  /** New reservation only: start on this date. */
  initialDate?: string | null;
  onSaved?: (saved: SavedBooking) => void;
}

interface FormState {
  customer: CustomerLite | null;
  contact_name: string;
  contact_phone: string;
  contact_email: string;
  reservation_type: ReservationType;
  event_type_id: string;
  package_id: string;
  event_date: string;
  start_time: string;
  end_time: string;
  guest_count: string;
  quoted_total: string;
  /** True while the quoted total is the figure worked out from the package, so it follows the guest count. */
  quoted_from_package: boolean;
  deposit_required: string;
  source: BookingSource;
  status: "pending" | "confirmed";
  special_requests: string;
  internal_notes: string;
}

type FieldName =
  | "customer"
  | "contact_name"
  | "contact_phone"
  | "contact_email"
  | "event_date"
  | "start_time"
  | "end_time"
  | "guest_count"
  | "quoted_total"
  | "deposit_required"
  | "special_requests"
  | "internal_notes";

type Errors = Partial<Record<FieldName, string>>;

const staffSources: BookingSource[] = ["staff", "phone", "walk_in"];

function blankState(date: string): FormState {
  return {
    customer: null,
    contact_name: "",
    contact_phone: "",
    contact_email: "",
    reservation_type: "dining",
    event_type_id: "",
    package_id: "",
    event_date: date,
    start_time: "",
    end_time: "",
    guest_count: "",
    quoted_total: "",
    quoted_from_package: false,
    deposit_required: "",
    source: "staff",
    status: "confirmed",
    special_requests: "",
    internal_notes: "",
  };
}

function stateFromBooking(booking: BookingDetail): FormState {
  return {
    customer: booking.customer,
    contact_name: booking.contact_name,
    contact_phone: booking.contact_phone,
    contact_email: booking.contact_email ?? "",
    reservation_type: booking.reservation_type,
    event_type_id: booking.event_type_id ?? "",
    package_id: booking.package_id ?? "",
    event_date: booking.event_date,
    start_time: booking.start_time.slice(0, 5),
    end_time: booking.end_time ? booking.end_time.slice(0, 5) : "",
    guest_count: String(booking.guest_count),
    quoted_total: booking.quoted_total !== null ? Number(booking.quoted_total).toFixed(2) : "",
    quoted_from_package: false,
    deposit_required: Number(booking.deposit_required) > 0 ? Number(booking.deposit_required).toFixed(2) : "",
    source: booking.source,
    status: booking.status === "pending" ? "pending" : "confirmed",
    special_requests: booking.special_requests ?? "",
    internal_notes: booking.internal_notes ?? "",
  };
}

function parseGuests(text: string): number | null {
  const trimmed = text.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  return Number(trimmed);
}

function packageLabel(pkg: EventPackage): string {
  const price =
    pkg.price !== null ? `${formatPeso(pkg.price)} ${priceBasisLabels[pkg.price_basis]}` : "price on request";
  const flags = [pkg.is_sample ? "sample" : null, pkg.is_active ? null : "inactive"].filter(Boolean);
  return `${pkg.name} · ${price}${flags.length > 0 ? ` (${flags.join(", ")})` : ""}`;
}

/** Create or edit a reservation in a side panel. */
export function BookingFormSheet({
  open,
  onOpenChange,
  booking = null,
  initialCustomerId = null,
  initialDate = null,
  onSaved,
}: BookingFormSheetProps) {
  const editing = Boolean(booking);
  const converted = Boolean(booking?.sale_id);
  const today = todayInManila();

  const [form, setForm] = React.useState<FormState>(() => blankState(today));
  const [errors, setErrors] = React.useState<Errors>({});
  const [formError, setFormError] = React.useState<string | null>(null);
  const customerTouched = React.useRef(false);

  const eventTypes = useEventTypes();
  const packages = useEventPackages();

  // Start from the reservation being edited, or from a blank form, each time the panel opens.
  React.useEffect(() => {
    if (!open) return;
    customerTouched.current = false;
    setErrors({});
    setFormError(null);
    setForm(booking ? stateFromBooking(booking) : blankState(isISODate(initialDate) ? initialDate : todayInManila()));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, booking?.id]);

  // A customer handed in by another page ("New reservation" on a customer's profile).
  const presetCustomer = useQuery({
    queryKey: [...qk.customers, "detail", initialCustomerId],
    queryFn: () => fetchCustomer(initialCustomerId as string),
    enabled: open && !editing && isUuid(initialCustomerId),
    staleTime: 60_000,
  });

  React.useEffect(() => {
    const customer = presetCustomer.data;
    if (!open || editing || !customer || customerTouched.current) return;
    setForm((current) =>
      current.customer
        ? current
        : {
            ...current,
            customer: {
              id: customer.id,
              full_name: customer.full_name,
              phone: customer.phone,
              email: customer.email,
              is_sample: customer.is_sample,
            },
            contact_name: customer.full_name,
            contact_phone: customer.phone ?? "",
            contact_email: customer.email ?? "",
          },
    );
  }, [open, editing, presetCustomer.data]);

  const typeOptions = eventTypes.data ?? [];
  const allPackages = packages.data ?? [];
  const selectedType = typeOptions.find((t) => t.id === form.event_type_id) ?? null;
  const selectedPackage = allPackages.find((p) => p.id === form.package_id) ?? null;
  const packageOptions = allPackages.filter(
    (p) => p.event_type_id === form.event_type_id && (p.is_active || p.id === form.package_id),
  );

  const guests = parseGuests(form.guest_count);
  const isEvent = form.reservation_type === "event";
  const quote = isEvent ? packageQuote(selectedPackage, guests) : null;
  const quotedAmount = parseAmount(form.quoted_total);
  const quoteApplied = quote !== null && quotedAmount !== null && quotedAmount === quote.amount;
  const warning = isEvent ? capacityWarning(guests, selectedPackage, selectedType) : null;

  function set<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((current) => ({ ...current, [key]: value }));
    if (key in errors) setErrors((current) => ({ ...current, [key]: undefined }));
  }

  /** Applies a change to the package or guest count and keeps a package-derived quote in step with it. */
  function applyPricingChange(change: Partial<FormState>) {
    setForm((current) => {
      const next = { ...current, ...change };
      if (converted || next.reservation_type !== "event") return next;
      const pkg = allPackages.find((p) => p.id === next.package_id) ?? null;
      const nextQuote = packageQuote(pkg, parseGuests(next.guest_count));
      const follows = next.quoted_from_package || next.quoted_total.trim() === "";
      if (!follows) return next;
      if (nextQuote) return { ...next, quoted_total: nextQuote.amount.toFixed(2), quoted_from_package: true };
      // The earlier figure came from a package that no longer applies: clear it rather than leave a stale price.
      return next.quoted_from_package ? { ...next, quoted_total: "", quoted_from_package: false } : next;
    });
  }

  function chooseCustomer(customer: CustomerLite | null) {
    customerTouched.current = true;
    setForm((current) =>
      customer
        ? {
            ...current,
            customer,
            contact_name: customer.full_name,
            contact_phone: customer.phone ?? "",
            contact_email: customer.email ?? "",
          }
        : { ...current, customer: null },
    );
    setErrors((current) => ({ ...current, customer: undefined, contact_name: undefined, contact_phone: undefined }));
  }

  function validate(): { input: BookingInput | null; found: Errors } {
    const found: Errors = {};

    if (!form.customer) found.customer = "Choose the customer, or add a new one.";

    const name = form.contact_name.trim();
    if (!name) found.contact_name = "Enter the contact person's name.";
    else if (name.length > 160) found.contact_name = "Keep the name under 160 characters.";

    const phone = form.contact_phone.trim();
    if (phone.replace(/\D/g, "").length < 5) found.contact_phone = "Enter a contact number.";
    else if (phone.length > 40) found.contact_phone = "Keep the number under 40 characters.";

    const email = form.contact_email.trim();
    if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) found.contact_email = "Enter a valid email address.";

    if (!isISODate(form.event_date)) found.event_date = "Choose the date.";
    if (!/^\d{2}:\d{2}$/.test(form.start_time)) found.start_time = "Choose the start time.";
    if (form.end_time && !/^\d{2}:\d{2}$/.test(form.end_time)) found.end_time = "Enter a valid end time, or leave it blank.";
    else if (form.end_time && form.end_time === form.start_time) found.end_time = "The end time is the same as the start time.";

    if (guests === null || guests < 1) found.guest_count = "Enter the number of guests.";
    else if (guests > 5000) found.guest_count = "The number of guests cannot be more than 5,000.";

    let quoted: number | null = null;
    if (form.quoted_total.trim() !== "") {
      quoted = parseAmount(form.quoted_total);
      if (quoted === null || quoted < 0) found.quoted_total = "Enter an amount, or leave it blank until a price is agreed.";
      else if (booking && !converted && quoted < Number(booking.amount_paid)) {
        found.quoted_total = `${formatPeso(booking.amount_paid)} has already been received, so the total cannot be lower than that.`;
      }
    }

    let deposit = 0;
    if (form.deposit_required.trim() !== "") {
      const parsed = parseAmount(form.deposit_required);
      if (parsed === null || parsed < 0) found.deposit_required = "Enter an amount, or leave it blank for no deposit.";
      else {
        deposit = parsed;
        if (quoted !== null && !found.quoted_total && deposit > quoted) {
          found.deposit_required = "The deposit cannot be more than the quoted total.";
        }
      }
    }

    if (form.special_requests.length > 2000) found.special_requests = "Keep this under 2,000 characters.";
    if (form.internal_notes.length > 2000) found.internal_notes = "Keep this under 2,000 characters.";

    if (Object.keys(found).length > 0 || !form.customer || guests === null) return { input: null, found };

    return {
      found,
      input: {
        customer_id: form.customer.id,
        contact_name: name,
        contact_phone: phone,
        contact_email: email ? email.toLowerCase() : null,
        reservation_type: form.reservation_type,
        event_type_id: isEvent && form.event_type_id ? form.event_type_id : null,
        package_id: isEvent && form.event_type_id && form.package_id ? form.package_id : null,
        event_date: form.event_date,
        start_time: form.start_time,
        end_time: form.end_time || null,
        guest_count: guests,
        special_requests: blankToNull(form.special_requests),
        internal_notes: blankToNull(form.internal_notes),
        quoted_total: quoted,
        deposit_required: deposit,
        source: form.source,
      },
    };
  }

  const save = useMutation({
    mutationFn: (input: BookingInput) => {
      if (!booking) return createBooking(input, form.status);
      if (!converted) return updateBooking(booking.id, input);
      // The price lives on the sales transaction once converted, so it is left untouched here.
      const { quoted_total: _quoted, deposit_required: _deposit, ...rest } = input;
      return updateBooking(booking.id, rest);
    },
    onSuccess: async (saved) => {
      await invalidateFinancials();
      toast.success(editing ? `${saved.reference} was updated.` : `Reservation ${saved.reference} created.`);
      onOpenChange(false);
      onSaved?.(saved);
    },
    onError: (e) => setFormError(getErrorMessage(e)),
  });

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const { input, found } = validate();
    setErrors(found);
    if (!input) {
      setFormError("Some details need attention. Check the fields marked above.");
      return;
    }
    setFormError(null);
    save.mutate(input);
  }

  const sourceOptions = staffSources.includes(form.source) ? staffSources : [form.source, ...staffSources];
  const endsNextDay = Boolean(form.end_time && form.start_time && form.end_time < form.start_time);
  const pastDate = !editing && isISODate(form.event_date) && form.event_date < today;

  return (
    <Sheet open={open} onOpenChange={(next) => (save.isPending ? undefined : onOpenChange(next))}>
      <SheetContent width="max-w-2xl" onInteractOutside={(e) => e.preventDefault()}>
        <form onSubmit={submit} noValidate className="flex min-h-0 flex-1 flex-col">
          <SheetHeader
            title={booking ? `Edit reservation ${booking.reference}` : "New reservation"}
            description={
              booking
                ? "Changes to the date, time, guests, price or contact are added to the reservation's timeline."
                : "For a booking taken by phone, in person or on behalf of a guest. Website requests arrive on their own."
            }
          />
          <SheetBody className="space-y-8">
            <FormSection title="Customer" description="The customer record this reservation belongs to, and who to contact about it.">
              <Field label="Customer" error={errors.customer}>
                {(p) => (
                  <CustomerPicker
                    {...p}
                    value={form.customer}
                    onChange={chooseCustomer}
                    placeholder="Search by name, phone or email, or add a new customer"
                  />
                )}
              </Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Contact name" error={errors.contact_name}>
                  {(p) => (
                    <Input {...p} value={form.contact_name} onChange={(e) => set("contact_name", e.target.value)} maxLength={160} autoComplete="off" />
                  )}
                </Field>
                <Field label="Contact number" error={errors.contact_phone}>
                  {(p) => (
                    <Input {...p} value={form.contact_phone} onChange={(e) => set("contact_phone", e.target.value)} inputMode="tel" maxLength={40} autoComplete="off" />
                  )}
                </Field>
              </div>
              <Field
                label="Contact email"
                optional
                error={errors.contact_email}
                hint="Filled in from the customer record. Change these if someone else is the contact for this booking."
              >
                {(p) => (
                  <Input {...p} type="email" value={form.contact_email} onChange={(e) => set("contact_email", e.target.value)} maxLength={254} autoComplete="off" />
                )}
              </Field>
            </FormSection>

            <FormSection title="Reservation">
              <fieldset>
                <legend className="mb-1.5 block text-[13px] font-medium text-charcoal">Type</legend>
                <div className="grid grid-cols-2 gap-2">
                  {(Object.keys(reservationTypeLabels) as ReservationType[]).map((type) => {
                    const selected = form.reservation_type === type;
                    return (
                      <label
                        key={type}
                        className={cn(
                          "flex items-start gap-2.5 rounded-sm border px-3 py-2.5 text-sm transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-gold/30",
                          selected ? "border-espresso bg-ivory text-espresso" : "border-line-strong bg-white text-charcoal hover:bg-sand",
                        )}
                      >
                        <input
                          type="radio"
                          name="reservation_type"
                          value={type}
                          checked={selected}
                          onChange={() => applyPricingChange({ reservation_type: type })}
                          className="mt-0.5 size-4 accent-espresso"
                        />
                        <span>
                          <span className="block font-medium">{reservationTypeLabels[type]}</span>
                          <span className="block text-xs text-muted">
                            {type === "dining" ? "A table at the restaurant" : "A celebration or gathering at the venue"}
                          </span>
                        </span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>

              {isEvent ? (
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field
                    label="Event type"
                    optional
                    hint={
                      eventTypes.isError
                        ? "Event types could not be loaded."
                        : selectedType && capacityText(selectedType.min_guests, selectedType.max_guests)
                          ? `Set for ${capacityText(selectedType.min_guests, selectedType.max_guests)}.`
                          : undefined
                    }
                  >
                    {(p) => (
                      <Select
                        {...p}
                        value={form.event_type_id}
                        disabled={eventTypes.isPending}
                        onChange={(e) => {
                          const id = e.target.value;
                          const keepPackage = allPackages.some((pkg) => pkg.id === form.package_id && pkg.event_type_id === id);
                          applyPricingChange({ event_type_id: id, package_id: keepPackage ? form.package_id : "" });
                        }}
                      >
                        <option value="">Not decided yet</option>
                        {typeOptions.map((type) => (
                          <option key={type.id} value={type.id}>
                            {type.name}
                            {type.is_published ? "" : " (not on the website)"}
                          </option>
                        ))}
                      </Select>
                    )}
                  </Field>
                  <Field
                    label="Package"
                    optional
                    hint={
                      !form.event_type_id
                        ? "Choose an event type to see its packages."
                        : packages.isError
                          ? "Packages could not be loaded."
                          : packageOptions.length === 0 && !packages.isPending
                            ? "No packages have been set up for this event type."
                            : selectedPackage && capacityText(selectedPackage.min_guests, selectedPackage.max_guests)
                              ? `Set for ${capacityText(selectedPackage.min_guests, selectedPackage.max_guests)}.`
                              : undefined
                    }
                  >
                    {(p) => (
                      <Select
                        {...p}
                        value={form.package_id}
                        disabled={!form.event_type_id || packages.isPending || packageOptions.length === 0}
                        onChange={(e) => applyPricingChange({ package_id: e.target.value })}
                      >
                        <option value="">No package</option>
                        {packageOptions.map((pkg) => (
                          <option key={pkg.id} value={pkg.id}>
                            {packageLabel(pkg)}
                          </option>
                        ))}
                      </Select>
                    )}
                  </Field>
                </div>
              ) : null}

              <div className="grid gap-4 sm:grid-cols-3">
                <Field
                  label="Date"
                  error={errors.event_date}
                  hint={
                    pastDate ? (
                      <span className="text-warning">This date has already passed.</span>
                    ) : isISODate(form.event_date) ? (
                      formatDate(form.event_date, "weekday")
                    ) : undefined
                  }
                >
                  {(p) => <Input {...p} type="date" value={form.event_date} onChange={(e) => set("event_date", e.target.value)} />}
                </Field>
                <Field label="Start time" error={errors.start_time}>
                  {(p) => <TimeSelect {...p} value={form.start_time} onChange={(e) => set("start_time", e.target.value)} />}
                </Field>
                <Field label="End time" optional error={errors.end_time} hint={endsNextDay ? "Ends after midnight, on the next day." : isEvent && !form.end_time ? "Without one, the event holds the venue until midnight." : undefined}>
                  {(p) => <TimeSelect {...p} placeholder="No end time" value={form.end_time} onChange={(e) => set("end_time", e.target.value)} />}
                </Field>
              </div>

              <Field
                label="Number of guests"
                error={errors.guest_count}
                hint={
                  isEvent && guests !== null && guests >= EXCLUSIVE_EVENT_GUESTS
                    ? "Takes the whole venue: no tables can be confirmed during this event."
                    : undefined
                }
                className="sm:max-w-[12rem]"
              >
                {(p) => (
                  <Input
                    {...p}
                    value={form.guest_count}
                    onChange={(e) => {
                      applyPricingChange({ guest_count: e.target.value.replace(/[^\d]/g, "") });
                      setErrors((current) => ({ ...current, guest_count: undefined }));
                    }}
                    inputMode="numeric"
                    maxLength={4}
                    className="tnum"
                    autoComplete="off"
                  />
                )}
              </Field>
              {warning ? (
                <p role="status" className="flex items-start gap-2 rounded-sm border border-warning/25 bg-warning-wash px-3 py-2 text-[13px] leading-snug text-warning">
                  <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
                  <span>{warning} You can still save the reservation.</span>
                </p>
              ) : null}
            </FormSection>

            <FormSection
              title="Price and deposit"
              description={
                converted
                  ? "This reservation has been converted into a sales transaction, so its price and payments are managed there."
                  : "Leave the quoted total blank until a price has been agreed."
              }
            >
              <div className="grid gap-4 sm:grid-cols-2">
                <Field
                  label="Quoted total"
                  optional
                  error={errors.quoted_total}
                  hint={
                    converted || !isEvent || !selectedPackage ? undefined : quote ? (
                      quoteApplied ? (
                        <>From the package: {quote.explanation}. You can change it.</>
                      ) : (
                        <>
                          Package price: {quote.explanation}.{" "}
                          <button
                            type="button"
                            className="font-medium text-gold-deep underline underline-offset-2"
                            onClick={() => {
                              setForm((current) => ({ ...current, quoted_total: quote.amount.toFixed(2), quoted_from_package: true }));
                              setErrors((current) => ({ ...current, quoted_total: undefined }));
                            }}
                          >
                            Use {formatPeso(quote.amount)}
                          </button>
                        </>
                      )
                    ) : selectedPackage.price === null ? (
                      "This package has no set price. Enter the amount agreed with the guest."
                    ) : (
                      `This package is ${formatPeso(selectedPackage.price)} per guest. Enter the number of guests to work out the total.`
                    )
                  }
                >
                  {(p) => (
                    <MoneyInput
                      {...p}
                      value={form.quoted_total}
                      disabled={converted}
                      onChange={(e) => {
                        setForm((current) => ({ ...current, quoted_total: e.target.value, quoted_from_package: false }));
                        setErrors((current) => ({ ...current, quoted_total: undefined }));
                      }}
                    />
                  )}
                </Field>
                <Field
                  label="Deposit required"
                  optional
                  error={errors.deposit_required}
                  hint={converted ? undefined : "The amount to collect to hold the booking. Leave blank if none."}
                >
                  {(p) => (
                    <MoneyInput
                      {...p}
                      value={form.deposit_required}
                      disabled={converted}
                      onChange={(e) => set("deposit_required", e.target.value)}
                    />
                  )}
                </Field>
              </div>
            </FormSection>

            <FormSection title="Requests and notes">
              <Field label="Special requests" optional error={errors.special_requests} hint="What the guest asked for. Guests can see this when they look up their reservation.">
                {(p) => (
                  <Textarea {...p} rows={3} value={form.special_requests} onChange={(e) => set("special_requests", e.target.value)} maxLength={2000} />
                )}
              </Field>
              <Field label="Internal notes" optional error={errors.internal_notes} hint="Seen by staff only.">
                {(p) => (
                  <Textarea {...p} rows={3} value={form.internal_notes} onChange={(e) => set("internal_notes", e.target.value)} maxLength={2000} />
                )}
              </Field>
            </FormSection>

            <FormSection title="Record keeping">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="How it was booked">
                  {(p) => (
                    <Select {...p} value={form.source} onChange={(e) => set("source", e.target.value as BookingSource)}>
                      {sourceOptions.map((source) => (
                        <option key={source} value={source}>
                          {bookingSourceLabels[source]}
                        </option>
                      ))}
                    </Select>
                  )}
                </Field>
                {!editing ? (
                  <Field label="Status" hint="Use Pending when the date still needs to be checked or approved.">
                    {(p) => (
                      <Select {...p} value={form.status} onChange={(e) => set("status", e.target.value as "pending" | "confirmed")}>
                        <option value="confirmed">Confirmed</option>
                        <option value="pending">Pending</option>
                      </Select>
                    )}
                  </Field>
                ) : null}
              </div>
            </FormSection>

            <FormError message={formError} />
          </SheetBody>
          <SheetFooter>
            <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={save.isPending}>
              Cancel
            </Button>
            <Button type="submit" loading={save.isPending}>
              {editing ? "Save changes" : "Create reservation"}
            </Button>
          </SheetFooter>
        </form>
      </SheetContent>
    </Sheet>
  );
}
