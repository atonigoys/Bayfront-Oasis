import { useQuery } from "@tanstack/react-query";
import { Ban, CircleCheck, Clock, type LucideIcon } from "lucide-react";
import * as React from "react";
import { Link, useSearchParams } from "react-router";
import { useContactInfo } from "@/components/site/content";
import { ContactDetails, SectionError, SectionLoading, TextLink } from "@/components/site/parts";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { emailPattern, fetchBookingStatus, phoneDigits } from "@/features/reservations-public/api";
import { usePageMeta } from "@/hooks/usePageMeta";
import { bookingStatusLabels } from "@/lib/constants";
import { formatDate, formatDateTime, formatTime, relativeDay } from "@/lib/dates";
import { isBackendConfigured } from "@/lib/env";
import { formatPeso } from "@/lib/money";
import { cn, plural } from "@/lib/utils";
import type { BookingStatus, PublicBookingStatus } from "@/types/domain";

const statusPresentation: Record<BookingStatus, { icon: LucideIcon; tone: string; summary: string }> = {
  pending: {
    icon: Clock,
    tone: "border-warning/30 bg-warning-wash text-warning",
    summary: "Your request has been received and is waiting for our team to confirm it.",
  },
  confirmed: {
    icon: CircleCheck,
    tone: "border-success/30 bg-success-wash text-success",
    summary: "Your reservation is confirmed.",
  },
  completed: {
    icon: CircleCheck,
    tone: "border-line-strong bg-sand text-walnut-soft",
    summary: "This reservation has taken place.",
  },
  cancelled: {
    icon: Ban,
    tone: "border-danger/30 bg-danger-wash text-danger",
    summary: "This reservation has been cancelled.",
  },
};

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-x-6 gap-y-0.5 py-3 sm:grid-cols-[11rem_minmax(0,1fr)]">
      <dt className="text-[13px] leading-6 text-muted">{label}</dt>
      <dd className="text-[15px] leading-6 text-charcoal">{children}</dd>
    </div>
  );
}

function StatusResult({ booking }: { booking: PublicBookingStatus }) {
  const presentation = statusPresentation[booking.status] ?? statusPresentation.pending;
  const Icon = presentation.icon;
  const what = [
    booking.reservation_type === "event" ? "Event" : "Table at the restaurant",
    booking.event_name,
    booking.package_name,
  ]
    .filter(Boolean)
    .join(" · ");
  const hasTotal = booking.quoted_total !== null && booking.quoted_total !== undefined;
  const deposit = Number(booking.deposit_required ?? 0);
  const paid = Number(booking.amount_paid ?? 0);
  const showMoney = hasTotal || deposit > 0 || paid > 0;
  const upcoming = booking.status === "pending" || booking.status === "confirmed";

  return (
    <div>
      <div className={cn("flex gap-4 rounded-sm border px-5 py-5", presentation.tone)}>
        <Icon className="mt-0.5 size-6 shrink-0" aria-hidden />
        <div>
          <p className="text-xl font-semibold leading-tight">{bookingStatusLabels[booking.status] ?? booking.status}</p>
          <p className="mt-1 text-[15px] leading-relaxed text-charcoal">{presentation.summary}</p>
        </div>
      </div>

      <h2 className="mt-10 font-serif text-2xl text-espresso">Reservation details</h2>
      <dl className="mt-3 divide-y divide-line border-y border-line">
        <Row label="Reference">
          <span className="tnum font-medium">{booking.reference}</span>
        </Row>
        <Row label="Reservation">{what}</Row>
        <Row label="Date">
          {formatDate(booking.event_date, "full")}
          {upcoming ? <span className="text-muted"> ({relativeDay(booking.event_date)})</span> : null}
        </Row>
        <Row label="Time">{formatTime(booking.start_time)}</Row>
        <Row label="Guests">{plural(booking.guest_count, "guest")}</Row>
        <Row label="Name">{booking.contact_name}</Row>
        {booking.special_requests ? (
          <Row label="Additional requests">
            <span className="whitespace-pre-line">{booking.special_requests}</span>
          </Row>
        ) : null}
        <Row label="Request sent">{formatDateTime(booking.created_at)}</Row>
      </dl>

      {showMoney ? (
        <>
          <h2 className="mt-10 font-serif text-2xl text-espresso">Payment</h2>
          <dl className="mt-3 divide-y divide-line border-y border-line">
            {hasTotal ? <Row label="Agreed total">{formatPeso(booking.quoted_total)}</Row> : null}
            {deposit > 0 ? <Row label="Deposit required">{formatPeso(deposit)}</Row> : null}
            <Row label="Paid so far">{formatPeso(paid)}</Row>
            {booking.balance !== null && booking.balance !== undefined ? (
              <Row label="Balance">
                <span className="font-semibold">{formatPeso(booking.balance)}</span>
              </Row>
            ) : null}
          </dl>
        </>
      ) : null}

      {booking.timeline.length > 0 ? (
        <>
          <h2 className="mt-10 font-serif text-2xl text-espresso">History</h2>
          <ol className="mt-4 space-y-5 border-l border-line-strong pl-5">
            {booking.timeline.map((entry, index) => (
              <li key={`${entry.at}-${index}`} className="relative">
                <span className="absolute -left-[1.5625rem] top-2 size-2 rounded-full bg-gold-deep" aria-hidden />
                <p className="text-[15px] leading-relaxed text-charcoal">{entry.description}</p>
                <p className="text-[13px] text-muted">{formatDateTime(entry.at)}</p>
              </li>
            ))}
          </ol>
        </>
      ) : null}
    </div>
  );
}

export default function ReservationStatusPage() {
  usePageMeta({
    title: "Check a reservation",
    description: "Use your reference with your email or phone number to see where your reservation request stands.",
  });
  const [params] = useSearchParams();
  const contactInfo = useContactInfo();
  const prefilled = (params.get("ref") ?? "").trim().toUpperCase().slice(0, 40);

  const [reference, setReference] = React.useState(prefilled);
  const [contact, setContact] = React.useState("");
  const [errors, setErrors] = React.useState<{ reference?: string; contact?: string }>({});
  const [lookup, setLookup] = React.useState<{ reference: string; contact: string } | null>(null);
  const resultRef = React.useRef<HTMLDivElement>(null);

  const status = useQuery({
    queryKey: ["public-booking-status", lookup?.reference, lookup?.contact],
    queryFn: () => fetchBookingStatus(lookup!.reference, lookup!.contact),
    enabled: Boolean(lookup) && isBackendConfigured,
    retry: false,
    staleTime: 0,
    gcTime: 0,
  });

  // Bring the answer into view once it arrives.
  React.useEffect(() => {
    if (lookup && !status.isFetching) resultRef.current?.focus({ preventScroll: false });
  }, [lookup, status.isFetching]);

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const ref = reference.trim();
    const value = contact.trim();
    const found: typeof errors = {};
    if (ref.replace(/^RSV-?/i, "").length < 4) found.reference = "Enter the reference from your confirmation, such as RSV-7K2M9Q.";
    if (!value) found.contact = "Enter the email or phone number you used.";
    else if (!emailPattern.test(value) && phoneDigits(value).length < 7) {
      found.contact = "Enter a full email address, or a phone number with at least 7 digits.";
    }
    setErrors(found);
    if (found.reference || found.contact) return;
    if (lookup && lookup.reference === ref && lookup.contact === value) void status.refetch();
    else setLookup({ reference: ref, contact: value });
  }

  return (
    <div className="container-site grid gap-12 pb-24 pt-12 lg:grid-cols-12 lg:gap-16 lg:pt-20">
      <div className="lg:col-span-5">
        <h1 className="display text-[clamp(2.4rem,5.6vw,4.25rem)] text-espresso">Check a reservation</h1>
        <p className="mt-5 max-w-[48ch] text-lg leading-relaxed text-muted">
          Enter your reference and the email or phone number you gave when you sent the request.
        </p>

        {!isBackendConfigured ? (
          <p role="status" className="mt-7 rounded-sm border border-warning/25 bg-warning-wash px-4 py-3 text-[15px] leading-relaxed text-warning">
            Reservation lookups are not connected yet in this preview.
          </p>
        ) : null}

        <form onSubmit={submit} noValidate className="mt-8 space-y-5">
          <Field label="Reference" error={errors.reference}>
            {(p) => (
              <Input
                {...p}
                className="tnum h-12 text-base uppercase placeholder:normal-case"
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                maxLength={40}
                value={reference}
                onChange={(e) => {
                  setReference(e.target.value.toUpperCase());
                  if (errors.reference) setErrors((prev) => ({ ...prev, reference: undefined }));
                }}
                autoFocus={!prefilled}
              />
            )}
          </Field>
          <Field label="Email or phone number" error={errors.contact} hint="The one you entered with your request.">
            {(p) => (
              <Input
                {...p}
                className="h-12 text-base"
                autoComplete="email"
                maxLength={254}
                value={contact}
                onChange={(e) => {
                  setContact(e.target.value);
                  if (errors.contact) setErrors((prev) => ({ ...prev, contact: undefined }));
                }}
                autoFocus={Boolean(prefilled)}
              />
            )}
          </Field>
          <Button type="submit" size="lg" loading={status.isFetching} disabled={!isBackendConfigured}>
            Check status
          </Button>
        </form>

        <p className="mt-10 text-[15px] text-muted">
          No reservation yet? <TextLink to="/reserve?type=dining">Reserve a Table</TextLink>
        </p>
      </div>

      <div ref={resultRef} tabIndex={-1} className="outline-none lg:col-span-6 lg:col-start-7" aria-live="polite">
        {!lookup ? null : status.isPending ? (
          <SectionLoading label="Looking up your reservation" />
        ) : status.isError ? (
          <SectionError
            error={status.error}
            onRetry={() => void status.refetch()}
            title="Your reservation could not be looked up"
          />
        ) : status.data ? (
          <>
            <StatusResult booking={status.data} />
            <div className="mt-10 flex flex-wrap items-center gap-x-7 gap-y-4">
              <Button variant="outline" onClick={() => void status.refetch()} loading={status.isFetching}>
                Refresh status
              </Button>
              <Link to="/contact" className="link-quiet pb-0.5 text-[15px] font-medium text-gold-deep">
                Contact us about this reservation
              </Link>
            </div>
          </>
        ) : (
          <div role="alert" className="max-w-xl">
            <p className="font-serif text-2xl leading-snug text-espresso">No reservation matches those details</p>
            <p className="mt-2.5 text-[15px] leading-relaxed text-muted">
              Check the reference, and use the same email or phone number you entered with the request. Both must match.
            </p>
            {contactInfo.phone || contactInfo.email ? (
              <>
                <p className="mt-6 text-[15px] text-charcoal">Still not found? Reach our team directly.</p>
                <ContactDetails info={contactInfo} showHours={false} className="mt-4" />
              </>
            ) : null}
          </div>
        )}
      </div>
    </div>
  );
}
