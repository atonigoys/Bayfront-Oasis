import { useMutation } from "@tanstack/react-query";
import { Check, Copy } from "lucide-react";
import * as React from "react";
import { Link, useLocation, useNavigate, useNavigationType, useSearchParams } from "react-router";
import { toast } from "sonner";
import { guestRange, useContactInfo, useSiteEventTypes } from "@/components/site/content";
import { ContactDetails, SectionError, SectionLoading, TextLink } from "@/components/site/parts";
import {
  clearDraft,
  clearSent,
  linkChoices,
  openDraft,
  readDraft,
  readSent,
  rememberSent,
  type SentRequest,
  writeDraft,
} from "@/features/reservations-public/draft";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { SampleBadge } from "@/components/ui/display";
import { Field, FormError } from "@/components/ui/field";
import { Input, Textarea } from "@/components/ui/input";
import { TimeSelect } from "@/components/ui/time-select";
import { useBusinessSettings, useEventPackages } from "@/features/content/api";
import {
  createBookingRequest,
  MAX_DAYS_AHEAD,
  MAX_GUESTS,
  MAX_REQUEST_LENGTH,
} from "@/features/reservations-public/api";
import {
  fieldStep,
  isStep,
  parseGuests,
  reachableStep,
  type ReservationErrors,
  type ReservationValues,
  type StepId,
  stepLabels,
  stepsFor,
  UNSURE_EVENT,
  validateStep,
} from "@/features/reservations-public/wizard";
import { usePageMeta } from "@/hooks/usePageMeta";
import { pageHeads } from "@/lib/seo";
import { priceBasisLabels, RESERVATION_HOURS } from "@/lib/constants";
import { addDays, formatDate, formatTime, nowTimeInManila, todayInManila } from "@/lib/dates";
import { isBackendConfigured } from "@/lib/env";
import { getErrorMessage } from "@/lib/errors";
import { formatPeso } from "@/lib/money";
import { cn, plural } from "@/lib/utils";
import type { EventPackage, EventType } from "@/types/domain";

const typeLabels = {
  dining: "A table at the restaurant",
  event: "An event or celebration",
} as const;

const controlSize = "h-12 text-base";

const choiceClass =
  "flex cursor-pointer items-start gap-4 rounded-sm border border-line-strong bg-white px-5 py-5 transition-[border-color,background-color,box-shadow] duration-300 hover:border-walnut-soft/60 has-[:checked]:border-gold-deep has-[:checked]:bg-gold-wash/50 has-[:checked]:shadow-[inset_0_0_0_1px_var(--color-gold-deep)] has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-gold-deep";

/**
 * Each step has its own address (/reserve?step=details), so it is its own entry in the browser
 * history and Back and Forward move between the steps. What has been entered is not in the
 * address: it is kept in memory (see features/reservations-public/draft.ts).
 */
function stepAddress(step: StepId | "sent"): string {
  return `/reserve?step=${step}`;
}

function packagePrice(item: EventPackage): string {
  if (item.price === null || item.price === undefined) return "Price on request";
  const price = Number(item.price);
  if (!Number.isFinite(price)) return "Price on request";
  return `${formatPeso(price, { whole: Number.isInteger(price) })} ${priceBasisLabels[item.price_basis] ?? ""}`.trim();
}

/** "for 50 to 200 guests", "for up to 200 guests", "for 50 guests or more". */
function listedRange(min: number | null, max: number | null): string {
  const format = (n: number) => n.toLocaleString("en-PH");
  if (min && max) return min === max ? `for ${format(min)} guests` : `for ${format(min)} to ${format(max)} guests`;
  if (max) return `for up to ${format(max)} guests`;
  if (min) return `for ${format(min)} guests or more`;
  return "for a different number of guests";
}

interface SummaryContext {
  values: ReservationValues;
  event: EventType | null;
  eventPackage: EventPackage | null;
}

/** What has been entered, as a list. Rows appear as their answers are given. */
function Summary({ values, event, eventPackage, className }: SummaryContext & { className?: string }) {
  const guests = parseGuests(values.guests);
  const rows: [string, React.ReactNode][] = [];
  if (values.type) rows.push(["Reservation", typeLabels[values.type]]);
  if (values.type === "event" && values.eventChoice) {
    rows.push(["Event", event ? event.name : values.eventChoice === UNSURE_EVENT ? "Not sure yet" : "—"]);
  }
  if (values.type === "event" && eventPackage) {
    rows.push(["Package", `${eventPackage.name} · ${packagePrice(eventPackage)}`]);
  }
  if (values.date) rows.push(["Date", formatDate(values.date, "full")]);
  if (values.time) rows.push(["Preferred time", formatTime(values.time)]);
  if (guests) rows.push(["Guests", plural(guests, "guest")]);
  if (values.fullName.trim()) rows.push(["Name", values.fullName.trim()]);
  if (values.phone.trim()) rows.push(["Contact number", values.phone.trim()]);
  if (values.email.trim()) rows.push(["Email", <span className="break-all">{values.email.trim()}</span>]);
  if (values.requests.trim()) {
    rows.push(["Additional requests", <span className="whitespace-pre-line">{values.requests.trim()}</span>]);
  }

  if (rows.length === 0) return null;
  return (
    <dl className={cn("divide-y divide-line border-y border-line", className)}>
      {rows.map(([label, value]) => (
        <div key={label} className="grid gap-x-6 gap-y-0.5 py-3 sm:grid-cols-[10.5rem_minmax(0,1fr)]">
          <dt className="text-[13px] leading-6 text-muted">{label}</dt>
          <dd className="text-[15px] leading-6 text-charcoal">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function StepIndicator({
  steps,
  current,
  onGoTo,
}: {
  steps: StepId[];
  current: StepId;
  onGoTo: (step: StepId) => void;
}) {
  const currentIndex = steps.indexOf(current);
  return (
    <nav aria-label="Reservation steps">
      <div className="sm:hidden">
        <p className="text-[15px] text-muted">
          Step {currentIndex + 1} of {steps.length}: <span className="font-medium text-charcoal">{stepLabels[current]}</span>
        </p>
        {/* How far along, as a line that fills step by step. */}
        <div className="mt-3 h-0.5 bg-line-strong" aria-hidden>
          <div
            className="h-full bg-gold-deep transition-[width] duration-500 ease-out-quart"
            style={{ width: `${((currentIndex + 1) / steps.length) * 100}%` }}
          />
        </div>
      </div>
      <ol className="hidden flex-wrap gap-x-5 gap-y-3 text-sm sm:flex">
        {steps.map((id, index) => {
          const state = index < currentIndex ? "done" : index === currentIndex ? "current" : "upcoming";
          return (
            <li key={id} aria-current={state === "current" ? "step" : undefined} className="flex items-center gap-2">
              <span
                aria-hidden
                className={cn(
                  "tnum grid size-6 place-items-center rounded-full text-xs font-semibold",
                  state === "current" && "bg-espresso text-ivory shadow-[0_0_0_3px_var(--color-gold-wash)]",
                  state === "done" && "bg-gold-wash text-gold-deep",
                  state === "upcoming" && "border border-line-strong text-faint",
                )}
              >
                {state === "done" ? <Check className="size-3.5" strokeWidth={2.5} /> : index + 1}
              </span>
              {state === "done" ? (
                <button
                  type="button"
                  onClick={() => onGoTo(id)}
                  className="text-charcoal underline-offset-4 hover:underline"
                  aria-label={`Go back to ${stepLabels[id]} (completed)`}
                >
                  {stepLabels[id]}
                </button>
              ) : (
                <span className={state === "current" ? "font-medium text-charcoal" : "text-faint"}>{stepLabels[id]}</span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

function Confirmation({ submitted, onAnother }: { submitted: SentRequest; onAnother: () => void }) {
  const headingRef = React.useRef<HTMLHeadingElement>(null);
  const [copied, setCopied] = React.useState(false);
  const reference = submitted.booking.reference;

  React.useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: "instant" });
    headingRef.current?.focus({ preventScroll: true });
  }, []);

  async function copyReference() {
    try {
      await navigator.clipboard.writeText(reference);
      setCopied(true);
      toast.success("Reference copied.");
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      toast.error("The reference could not be copied. Select it and copy it by hand.");
    }
  }

  return (
    <div className="container-site pb-24 pt-12 lg:pt-20">
      <div className="max-w-3xl">
        <h1
          ref={headingRef}
          tabIndex={-1}
          className="display text-[clamp(2.4rem,5.6vw,4.25rem)] font-light tracking-[-0.015em] text-espresso outline-none"
        >
          Your request has been received
        </h1>
        <p className="mt-5 max-w-[56ch] text-lg leading-relaxed text-muted">
          It is <strong className="font-semibold text-charcoal">pending</strong>. This is not yet a confirmed reservation:
          it becomes one when our team confirms it.
        </p>

        <div className="mt-10 rounded-sm border border-gold/45 bg-white px-6 py-7 shadow-raised sm:px-9 sm:py-8">
          <p className="text-[13px] text-muted">Your reference</p>
          <div className="mt-1 flex flex-wrap items-center gap-x-6 gap-y-3">
            <p className="tnum select-all font-serif text-[clamp(2rem,5.4vw,2.9rem)] leading-tight tracking-[0.04em] text-espresso">
              {reference}
            </p>
            <Button variant="outline" onClick={() => void copyReference()}>
              {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
              {copied ? "Copied" : "Copy reference"}
            </Button>
          </div>
          <p className="mt-4 max-w-[58ch] text-[15px] leading-relaxed text-muted">
            Keep this reference. Together with the email or phone number you gave, it lets you check the status of your
            request at any time.
          </p>
        </div>

        <h2 className="mt-12 font-serif text-[1.75rem] font-light text-espresso">What you sent</h2>
        <Summary {...submitted} className="mt-4" />

        <div className="mt-10 flex flex-wrap items-center gap-x-7 gap-y-4">
          <Button asChild size="lg">
            <Link to={`/reservation?ref=${encodeURIComponent(reference)}`}>Check a Reservation</Link>
          </Button>
          <Button variant="outline" size="lg" onClick={onAnother}>
            Make another request
          </Button>
          <TextLink to="/">Back to the home page</TextLink>
        </div>
      </div>
    </div>
  );
}

export default function ReservePage() {
  usePageMeta(pageHeads.reserve());
  const [params] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const cameBack = useNavigationType() === "POP";
  const settingsQuery = useBusinessSettings();
  const { settings } = settingsQuery;
  const contact = useContactInfo();
  const events = useSiteEventTypes();
  const packagesQuery = useEventPackages({ activeOnly: true });
  const today = todayInManila();
  const lastDate = addDays(today, MAX_DAYS_AHEAD);

  // The request under way is picked up again; a link that names what to reserve sets that much of it.
  const [values, setValues] = React.useState<ReservationValues>(() => openDraft(location.key, params, cameBack));
  const [errors, setErrors] = React.useState<ReservationErrors>({});

  // The step comes from the address. A link that names what to reserve opens on the date; a
  // guest is never shown a step that is further along than their answers allow.
  const stepParam = params.get("step");
  const requestedStep: StepId = isStep(stepParam, values.type) ? stepParam : linkChoices(params) && values.type ? "when" : "type";
  const step = reachableStep(requestedStep, values, today);
  // A request that was sent, while its confirmation is the page being shown.
  const submitted = stepParam === "sent" ? readSent() : null;

  const formRef = React.useRef<HTMLFormElement>(null);
  const headingRef = React.useRef<HTMLHeadingElement>(null);
  const shownStep = React.useRef(step);
  const keepErrors = React.useRef(false);

  const eventTypes = events.eventTypes;
  const allPackages = packagesQuery.data;
  const selectedEvent = eventTypes.find((item) => item.slug === values.eventChoice) ?? null;
  const eventPackages = selectedEvent ? (allPackages ?? []).filter((item) => item.event_type_id === selectedEvent.id) : [];
  const selectedPackage = eventPackages.find((item) => item.id === values.packageId) ?? null;
  const steps = stepsFor(values.type);
  const stepIndex = Math.max(0, steps.indexOf(step));
  const guests = parseGuests(values.guests);

  // Set the instant a request is handed over for sending. The mutation's own "pending" is only
  // known after the next render, so two presses in quick succession could both get past it.
  const sending = React.useRef(false);
  const mutation = useMutation({
    mutationFn: createBookingRequest,
    onError: () => {
      // It did not go through, so the guest may try again.
      sending.current = false;
    },
    onSuccess: (booking) => {
      // The request is forgotten the moment it is sent, and the confirmation takes the place of
      // the review step in the history. Going Back then finds an empty form, so the same
      // request cannot be sent a second time; going Forward shows the confirmation again.
      rememberSent({ booking, values, event: selectedEvent, eventPackage: selectedPackage });
      // The answers on screen are emptied once the confirmation is the page shown (see below);
      // emptying them here would show the first step for a moment and pull the address with it.
      clearDraft();
      void navigate(stepAddress("sent"), { replace: true });
    },
  });

  // Keep the unfinished request while the guest is elsewhere on the site.
  React.useEffect(() => {
    writeDraft(values);
  }, [values]);

  // A link followed while the form is already open (from the menu, say) is taken up too.
  React.useEffect(() => {
    setValues(openDraft(location.key, params, cameBack));
  }, [location.key, params, cameBack]);

  // Away from the review, a finished or failed sending is forgotten, so a new request can be sent.
  const resetSending = mutation.reset;
  React.useEffect(() => {
    if (stepParam !== "review") {
      sending.current = false;
      resetSending();
    }
  }, [stepParam, resetSending]);

  // Keep the address in step with what is shown.
  React.useEffect(() => {
    if (submitted || stepParam === null || stepParam === step) return;
    void navigate(stepAddress(step), { replace: true });
  }, [submitted, stepParam, step, navigate]);

  // A link can arrive with only a package: work out which event it belongs to.
  React.useEffect(() => {
    if (!values.packageId || !allPackages || events.isPending) return;
    const linked = allPackages.find((item) => item.id === values.packageId);
    const owner = linked ? eventTypes.find((item) => item.id === linked.event_type_id) : undefined;
    if (!linked || !owner) {
      setValues((v) => ({ ...v, packageId: "" }));
    } else if (!values.eventChoice) {
      setValues((v) => ({ ...v, eventChoice: owner.slug }));
    } else if (values.eventChoice !== owner.slug) {
      setValues((v) => ({ ...v, packageId: "" }));
    }
  }, [values.packageId, values.eventChoice, allPackages, eventTypes, events.isPending]);

  // Drop an event from the link that is not (or no longer) offered.
  React.useEffect(() => {
    if (events.isPending || events.isError) return;
    if (values.eventChoice && values.eventChoice !== UNSURE_EVENT && !eventTypes.some((item) => item.slug === values.eventChoice)) {
      setValues((v) => ({ ...v, eventChoice: "", packageId: "" }));
    }
  }, [values.eventChoice, eventTypes, events.isPending, events.isError]);

  // On each new step, however it was reached, bring its heading into view and move focus to it.
  React.useEffect(() => {
    if (shownStep.current === step) return;
    shownStep.current = step;
    if (keepErrors.current) {
      // Sent back from the review to a step that needs attention: go to the first problem on it.
      keepErrors.current = false;
      focusFirstProblem();
      return;
    }
    setErrors({});
    const heading = headingRef.current;
    if (!heading) return;
    if (heading.getBoundingClientRect().top < 96) heading.scrollIntoView({ block: "start" });
    heading.focus({ preventScroll: true });
  }, [step]);

  function set<K extends keyof ReservationValues>(field: K, value: ReservationValues[K]) {
    setValues((v) => ({ ...v, [field]: value }));
    if (errors[field]) setErrors((e) => ({ ...e, [field]: undefined }));
  }

  function goTo(next: StepId, withErrors = false) {
    mutation.reset();
    if (next === step) return;
    keepErrors.current = withErrors;
    // Where the step before this one in the history is the step wanted, go back to it, so the
    // form's own Back button and the browser's do the same thing.
    const cameFrom = (location.state as { from?: StepId } | null)?.from;
    if (cameFrom === next) void navigate(-1);
    else void navigate(stepAddress(next), { state: { from: step } });
  }

  function focusFirstProblem() {
    window.requestAnimationFrame(() => {
      const form = formRef.current;
      const target =
        form?.querySelector<HTMLElement>('[aria-invalid="true"]') ??
        form?.querySelector<HTMLElement>("[data-invalid] input");
      target?.focus();
    });
  }

  function handleContinue() {
    // A request already on its way is not sent again.
    if (sending.current || mutation.isPending || mutation.isSuccess) return;
    const found = validateStep(step, values, today);
    const fields = Object.keys(found) as (keyof ReservationValues)[];
    if (fields.length > 0) {
      setErrors(found);
      if (step === "review") {
        // Send the guest back to the earliest step that needs attention.
        const target = steps.find((id) => fields.some((field) => fieldStep[field] === id)) ?? steps[0];
        goTo(target, true);
      }
      focusFirstProblem();
      return;
    }
    if (step === "review") {
      if (!isBackendConfigured || guests === null || !values.type) return;
      sending.current = true;
      mutation.mutate({
        fullName: values.fullName,
        phone: values.phone,
        email: values.email,
        reservationType: values.type,
        date: values.date,
        time: values.time.slice(0, 5),
        guestCount: guests,
        eventTypeId: selectedEvent ? selectedEvent.id : null,
        packageId: selectedPackage ? selectedPackage.id : null,
        specialRequests: values.requests,
      });
      return;
    }
    goTo(steps[stepIndex + 1] ?? "review");
  }

  function startOver() {
    clearSent();
    clearDraft();
    setValues(readDraft());
    setErrors({});
    sending.current = false;
    mutation.reset();
    void navigate(stepAddress("type"));
    window.scrollTo({ top: 0, left: 0, behavior: "instant" });
  }

  if (submitted) return <Confirmation submitted={submitted} onAnother={startOver} />;

  if (!settings.reservations_enabled) {
    return (
      <div className="container-site pb-24 pt-12 lg:pt-20">
        <div className="max-w-2xl">
          <h1 className="display text-[clamp(2.4rem,5.6vw,4.25rem)] font-light tracking-[-0.015em] text-espresso">Online reservations are paused</h1>
          <p className="mt-5 whitespace-pre-line text-lg leading-relaxed text-muted">
            {settings.reservation_notice?.trim() ||
              "Online reservations are not being accepted at the moment. Please contact us directly."}
          </p>
          {contact.hasAny ? <ContactDetails info={contact} className="mt-10" /> : null}
          <p className="mt-10">
            <TextLink to="/reservation">Check a Reservation</TextLink>
          </p>
        </div>
      </div>
    );
  }

  // Shown when the guest count falls outside what the chosen event or package is listed for.
  const listedFor = selectedPackage
    ? { what: "This package", min: selectedPackage.min_guests, max: selectedPackage.max_guests }
    : selectedEvent
      ? { what: selectedEvent.name, min: selectedEvent.min_guests, max: selectedEvent.max_guests }
      : null;
  const capacityNote =
    listedFor && guests && ((listedFor.max && guests > listedFor.max) || (listedFor.min && guests < listedFor.min))
      ? `You entered ${plural(guests, "guest")}. ${listedFor.what} is listed ${listedRange(listedFor.min, listedFor.max)}. You can still send the request and our team will advise.`
      : null;

  // What has been chosen so far, in a few words.
  const chosen = [
    values.type ? typeLabels[values.type] : null,
    values.date ? formatDate(values.date, "full") : null,
    values.time ? formatTime(values.time) : null,
    guests ? plural(guests, "guest") : null,
  ].filter((part): part is string => Boolean(part));

  return (
    <div className="container-site grid gap-12 pb-24 pt-10 lg:grid-cols-12 lg:gap-16 lg:pb-36 lg:pt-20">
      <div className="lg:col-span-7">
        {/* The full welcome on the first step; afterwards a smaller heading, so the step itself is in view. */}
        <h1
          className={cn(
            "display font-light tracking-[-0.015em] text-espresso",
            stepIndex === 0 ? "max-w-[16ch] text-[clamp(2.4rem,5.6vw,4.25rem)]" : "text-[clamp(1.6rem,3vw,2.25rem)]",
          )}
        >
          Your Next Unforgettable Moment <em className="not-italic text-gold-deep">Starts Here.</em>
        </h1>
        {stepIndex === 0 ? (
          <p className="mt-6 max-w-[56ch] text-lg leading-[1.75] text-muted">
            Book a table by the bay, or tell us about the celebration you are planning. It takes a few short steps.
          </p>
        ) : null}
        <p
          className={cn(
            "max-w-[56ch] rounded-sm border border-gold/45 bg-gold-wash px-5 py-3.5 text-[15px] leading-relaxed text-charcoal",
            stepIndex === 0 ? "mt-6" : "mt-4",
          )}
        >
          Every request is <strong className="font-semibold">pending</strong> until the Bayfront Oasis team confirms it.
          You get a reference number as soon as you send it.
        </p>

        {!isBackendConfigured ? (
          <p role="status" className="mt-7 rounded-sm border border-warning/25 bg-warning-wash px-4 py-3 text-[15px] leading-relaxed text-warning">
            Online reservations are not connected yet in this preview. You can go through the steps, but a request cannot
            be sent until the site is connected to its database.
          </p>
        ) : null}

        <div className="mt-10">
          <StepIndicator steps={steps} current={step} onGoTo={(id) => goTo(id)} />
        </div>

        {/* On a phone the side summary is out of sight, so what has been chosen is said here in one line. */}
        {stepIndex > 0 && step !== "review" && chosen.length > 0 ? (
          <p className="mt-4 text-[15px] leading-relaxed text-muted lg:hidden">
            <span className="text-charcoal">{chosen.join(" · ")}</span>{" "}
            <button
              type="button"
              onClick={() => goTo(steps[0])}
              className="ml-1 font-medium text-gold-deep underline underline-offset-4 hover:no-underline"
            >
              Change
            </button>
          </p>
        ) : null}

        <form
          ref={formRef}
          noValidate
          className="mt-8 rounded-sm border border-line bg-white px-5 py-7 shadow-raised sm:px-9 sm:py-10"
          onSubmit={(event) => {
            event.preventDefault();
            handleContinue();
          }}
        >
          {step === "type" ? (
            <fieldset data-invalid={errors.type ? "" : undefined}>
              <legend>
                <h2 ref={headingRef} tabIndex={-1} className="font-serif text-[clamp(1.75rem,3vw,2.15rem)] font-light leading-tight text-espresso outline-none">
                  What would you like to reserve?
                </h2>
              </legend>
              <div className="mt-6 grid gap-3">
                <label className={choiceClass}>
                  <input
                    type="radio"
                    name="reservation-type"
                    className="mt-1 size-4 shrink-0 accent-espresso"
                    checked={values.type === "dining"}
                    onChange={() => set("type", "dining")}
                  />
                  <span>
                    <span className="block font-serif text-xl text-espresso">{typeLabels.dining}</span>
                    <span className="mt-0.5 block text-[15px] leading-relaxed text-muted">
                      For lunch, dinner or drinks at the resto bar.
                    </span>
                  </span>
                </label>
                <label className={choiceClass}>
                  <input
                    type="radio"
                    name="reservation-type"
                    className="mt-1 size-4 shrink-0 accent-espresso"
                    checked={values.type === "event"}
                    onChange={() => set("type", "event")}
                  />
                  <span>
                    <span className="block font-serif text-xl text-espresso">{typeLabels.event}</span>
                    <span className="mt-0.5 block text-[15px] leading-relaxed text-muted">
                      {eventTypes.length > 0
                        ? `${eventTypes.map((item) => item.name).join(", ")}.`
                        : "Tell us about the occasion you are planning."}
                    </span>
                  </span>
                </label>
              </div>
              {errors.type ? (
                <p role="alert" className="mt-3 text-[13px] text-danger">
                  {errors.type}
                </p>
              ) : null}
            </fieldset>
          ) : null}

          {step === "when" ? (
            <div>
              <h2 ref={headingRef} tabIndex={-1} className="font-serif text-[clamp(1.75rem,3vw,2.15rem)] font-light leading-tight text-espresso outline-none">
                When, and for how many?
              </h2>
              <div className="mt-6 grid gap-5 sm:grid-cols-2">
                <Field label="Preferred date" error={errors.date}>
                  {(p) => (
                    <DatePicker
                      {...p}
                      className={controlSize}
                      min={today}
                      max={lastDate}
                      value={values.date}
                      onValueChange={(date) => set("date", date)}
                    />
                  )}
                </Field>
                <Field label="Preferred time" error={errors.time} hint={`${formatTime(RESERVATION_HOURS.first)} to ${formatTime(RESERVATION_HOURS.last)}, Philippine time.`}>
                  {(p) => (
                    <TimeSelect
                      {...p}
                      className={controlSize}
                      hours={RESERVATION_HOURS}
                      after={values.date === today ? nowTimeInManila().slice(0, 5) : undefined}
                      value={values.time}
                      onValueChange={(time) => set("time", time)}
                    />
                  )}
                </Field>
                <Field label="Number of guests" error={errors.guests} className="sm:col-span-2 sm:max-w-[calc(50%-0.625rem)]">
                  {(p) => (
                    <Input
                      {...p}
                      type="text"
                      inputMode="numeric"
                      autoComplete="off"
                      className={controlSize}
                      maxLength={7}
                      value={values.guests}
                      onChange={(e) => set("guests", e.target.value)}
                    />
                  )}
                </Field>
              </div>
              {values.type === "dining" && guests && guests > MAX_GUESTS / 100 ? (
                <p className="mt-5 max-w-[56ch] text-[15px] leading-relaxed text-muted">
                  Planning for a larger group? You can also{" "}
                  <button
                    type="button"
                    className="font-medium text-gold-deep underline underline-offset-4 hover:no-underline"
                    onClick={() => set("type", "event")}
                  >
                    send this as an event inquiry
                  </button>
                  .
                </p>
              ) : null}
            </div>
          ) : null}

          {step === "event" ? (
            <div>
              <h2 ref={headingRef} tabIndex={-1} className="font-serif text-[clamp(1.75rem,3vw,2.15rem)] font-light leading-tight text-espresso outline-none">
                About your event
              </h2>
              {events.isPending ? (
                <SectionLoading label="Loading events" />
              ) : events.isError ? (
                <SectionError
                  className="mt-6"
                  error={events.error}
                  onRetry={events.refetch}
                  title="The list of events could not be loaded"
                />
              ) : (
                <>
                  <fieldset className="mt-6" data-invalid={errors.eventChoice ? "" : undefined}>
                    <legend className="text-[15px] font-medium text-charcoal">What kind of event is it?</legend>
                    <div className="mt-3 grid gap-3 sm:grid-cols-2">
                      {eventTypes.map((item) => (
                        <label key={item.id} className={choiceClass}>
                          <input
                            type="radio"
                            name="event-type"
                            className="mt-1 size-4 shrink-0 accent-espresso"
                            checked={values.eventChoice === item.slug}
                            onChange={() => setValues((v) => ({ ...v, eventChoice: item.slug, packageId: "" }))}
                          />
                          <span>
                            <span className="block font-serif text-lg leading-snug text-espresso">{item.name}</span>
                            {guestRange(item.min_guests, item.max_guests) ? (
                              <span className="mt-0.5 block text-[13px] text-muted">
                                {guestRange(item.min_guests, item.max_guests)}
                              </span>
                            ) : null}
                          </span>
                        </label>
                      ))}
                      <label className={choiceClass}>
                        <input
                          type="radio"
                          name="event-type"
                          className="mt-1 size-4 shrink-0 accent-espresso"
                          checked={values.eventChoice === UNSURE_EVENT}
                          onChange={() => setValues((v) => ({ ...v, eventChoice: UNSURE_EVENT, packageId: "" }))}
                        />
                        <span>
                          <span className="block font-serif text-lg leading-snug text-espresso">Not sure yet</span>
                          <span className="mt-0.5 block text-[13px] text-muted">Describe it in your request.</span>
                        </span>
                      </label>
                    </div>
                    {errors.eventChoice ? (
                      <p role="alert" className="mt-3 text-[13px] text-danger">
                        {errors.eventChoice}
                      </p>
                    ) : null}
                  </fieldset>

                  {selectedEvent && eventPackages.length > 0 ? (
                    <fieldset className="mt-9">
                      <legend className="text-[15px] font-medium text-charcoal">
                        Package <span className="ml-1.5 font-normal text-faint">optional</span>
                      </legend>
                      <div className="mt-3 grid gap-3">
                        <label className={choiceClass}>
                          <input
                            type="radio"
                            name="event-package"
                            className="mt-1 size-4 shrink-0 accent-espresso"
                            checked={!selectedPackage}
                            onChange={() => set("packageId", "")}
                          />
                          <span>
                            <span className="block text-base font-medium text-charcoal">No package yet</span>
                            <span className="mt-0.5 block text-[13px] text-muted">
                              Our team will go through the options with you.
                            </span>
                          </span>
                        </label>
                        {eventPackages.map((item) => (
                          <label key={item.id} className={choiceClass}>
                            <input
                              type="radio"
                              name="event-package"
                              className="mt-1 size-4 shrink-0 accent-espresso"
                              checked={values.packageId === item.id}
                              onChange={() => set("packageId", item.id)}
                            />
                            <span className="min-w-0 flex-1">
                              <span className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-0.5">
                                <span className="font-serif text-lg leading-snug text-espresso">
                                  {item.name}
                                  {item.is_sample ? <SampleBadge className="ml-2 align-middle font-sans" /> : null}
                                </span>
                                <span className="text-[15px] text-charcoal">{packagePrice(item)}</span>
                              </span>
                              {guestRange(item.min_guests, item.max_guests) ? (
                                <span className="mt-0.5 block text-[13px] text-muted">
                                  {guestRange(item.min_guests, item.max_guests)}
                                </span>
                              ) : null}
                            </span>
                          </label>
                        ))}
                      </div>
                      <p className="mt-3 text-[13px] text-muted">
                        <Link
                          to={`/events/${selectedEvent.slug}`}
                          target="_blank"
                          rel="noopener"
                          className="text-gold-deep underline underline-offset-4 hover:no-underline"
                        >
                          See what each package includes
                        </Link>{" "}
                        (opens in a new tab).
                      </p>
                    </fieldset>
                  ) : null}

                  {capacityNote ? (
                    <p role="status" className="mt-6 max-w-[60ch] text-[15px] leading-relaxed text-warning">
                      {capacityNote}
                    </p>
                  ) : null}
                </>
              )}
            </div>
          ) : null}

          {step === "details" ? (
            <div>
              <h2 ref={headingRef} tabIndex={-1} className="font-serif text-[clamp(1.75rem,3vw,2.15rem)] font-light leading-tight text-espresso outline-none">
                Your details
              </h2>
              <div className="mt-6 grid gap-5 sm:grid-cols-2">
                <Field label="Full name" error={errors.fullName} className="sm:col-span-2">
                  {(p) => (
                    <Input
                      {...p}
                      className={controlSize}
                      autoComplete="name"
                      maxLength={160}
                      value={values.fullName}
                      onChange={(e) => set("fullName", e.target.value)}
                    />
                  )}
                </Field>
                <Field label="Contact number" error={errors.phone}>
                  {(p) => (
                    <Input
                      {...p}
                      type="tel"
                      inputMode="tel"
                      className={controlSize}
                      autoComplete="tel"
                      maxLength={40}
                      value={values.phone}
                      onChange={(e) => set("phone", e.target.value)}
                    />
                  )}
                </Field>
                <Field label="Email" error={errors.email}>
                  {(p) => (
                    <Input
                      {...p}
                      type="email"
                      inputMode="email"
                      className={controlSize}
                      autoComplete="email"
                      maxLength={254}
                      value={values.email}
                      onChange={(e) => set("email", e.target.value)}
                    />
                  )}
                </Field>
                <Field
                  label="Additional requests"
                  optional
                  error={errors.requests}
                  hint={
                    values.requests.length > MAX_REQUEST_LENGTH - 300
                      ? `${(MAX_REQUEST_LENGTH - values.requests.trim().length).toLocaleString("en-PH")} characters left.`
                      : "Occasion, seating, dietary needs, or anything else our team should know."
                  }
                  className="sm:col-span-2"
                >
                  {(p) => (
                    <Textarea
                      {...p}
                      rows={5}
                      className="text-base"
                      value={values.requests}
                      onChange={(e) => set("requests", e.target.value)}
                    />
                  )}
                </Field>
              </div>
              <p className="mt-5 max-w-[60ch] text-[13px] leading-relaxed text-muted">
                Your details are kept with this reservation in our records, so our team can reach you and you can check
                its status. See our{" "}
                <Link
                  to="/policies#privacy"
                  target="_blank"
                  rel="noopener"
                  className="text-gold-deep underline underline-offset-4 hover:no-underline"
                >
                  privacy policy
                </Link>{" "}
                (opens in a new tab).
              </p>
            </div>
          ) : null}

          {step === "review" ? (
            <div>
              <h2 ref={headingRef} tabIndex={-1} className="font-serif text-[clamp(1.75rem,3vw,2.15rem)] font-light leading-tight text-espresso outline-none">
                Review your request
              </h2>
              <p className="mt-2 text-[15px] text-muted">Check the details, then send. You can go back to change anything.</p>
              <Summary values={values} event={selectedEvent} eventPackage={selectedPackage} className="mt-6" />
              {capacityNote ? (
                <p role="status" className="mt-5 max-w-[60ch] text-[15px] leading-relaxed text-warning">
                  {capacityNote}
                </p>
              ) : null}
              <p className="mt-5 max-w-[60ch] text-[13px] leading-relaxed text-muted">
                By sending this request you agree to our{" "}
                <Link
                  to="/policies#reservation-policy"
                  target="_blank"
                  rel="noopener"
                  className="text-gold-deep underline underline-offset-4 hover:no-underline"
                >
                  reservation policy
                </Link>{" "}
                and{" "}
                <Link
                  to="/policies#terms"
                  target="_blank"
                  rel="noopener"
                  className="text-gold-deep underline underline-offset-4 hover:no-underline"
                >
                  terms of use
                </Link>{" "}
                (both open in a new tab).
              </p>
              {mutation.isError ? (
                <div className="mt-6">
                  <FormError message={getErrorMessage(mutation.error, "Your request could not be sent. Please try again.")} />
                </div>
              ) : null}
              {!isBackendConfigured ? (
                <p className="mt-6 text-[15px] leading-relaxed text-warning">
                  This preview is not connected to a database, so the request cannot be sent.
                </p>
              ) : null}
            </div>
          ) : null}

          <div className="mt-10 flex flex-col-reverse gap-3 border-t border-line pt-7 sm:flex-row sm:items-center sm:justify-between">
            {stepIndex > 0 ? (
              <Button variant="ghost" size="lg" onClick={() => goTo(steps[stepIndex - 1])} disabled={mutation.isPending}>
                Back
              </Button>
            ) : (
              <span />
            )}
            {/* Gold always means "reserve": the step forward, and the sending of the request. */}
            {step === "review" ? (
              <Button type="submit" variant="gold" size="lg" className="sm:min-w-[15rem]" loading={mutation.isPending} disabled={!isBackendConfigured}>
                Send reservation request
              </Button>
            ) : (
              <Button type="submit" variant="gold" size="lg" className="sm:min-w-[11rem]">
                Continue
              </Button>
            )}
          </div>
        </form>
      </div>

      <aside className="lg:col-span-4 lg:col-start-9" aria-label="Your request so far">
        <div className="lg:sticky lg:top-[calc(var(--header-h)+2rem)]">
          {step !== "review" && (values.type || values.date) ? (
            <div className="mb-10 hidden rounded-sm bg-sand px-7 py-7 lg:block">
              <h2 className="font-serif text-2xl font-light text-espresso">Your request so far</h2>
              <Summary
                values={values}
                event={selectedEvent}
                eventPackage={selectedPackage}
                className="mt-4 divide-line-strong border-line-strong [&>div]:grid-cols-1"
              />
            </div>
          ) : null}
          <h2 className="font-serif text-2xl font-light text-espresso">Already sent a request?</h2>
          <p className="mt-2 text-[15px] leading-relaxed text-muted">
            Use your reference to see whether it has been confirmed.
          </p>
          <p className="mt-3">
            <TextLink to="/reservation">Check a Reservation</TextLink>
          </p>
          {contact.phone || contact.email ? (
            <>
              <h2 className="mt-10 font-serif text-2xl font-light text-espresso">Prefer to talk to us?</h2>
              <ContactDetails info={contact} showHours={false} className="mt-4" />
            </>
          ) : null}
        </div>
      </aside>
    </div>
  );
}
