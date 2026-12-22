import { Check } from "lucide-react";
import { Link, useParams } from "react-router";
import { eventImage, guestRange, useSiteEventTypes } from "@/components/site/content";
import {
  paragraphs,
  Photo,
  QuietNote,
  ReserveBand,
  Reveal,
  SectionError,
  SectionLoading,
  TextLink,
} from "@/components/site/parts";
import { Button } from "@/components/ui/button";
import { SampleBadge } from "@/components/ui/display";
import { useEventPackages } from "@/features/content/api";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { priceBasisLabels } from "@/lib/constants";
import { formatPeso } from "@/lib/money";
import type { EventPackage, EventType } from "@/types/domain";
import { NotFound } from "./NotFoundPage";

function inquiryLink(event: EventType, packageId?: string): string {
  const params = new URLSearchParams({ type: "event", event: event.slug });
  if (packageId) params.set("package", packageId);
  return `/reserve?${params.toString()}`;
}

function PackageEntry({ item, event }: { item: EventPackage; event: EventType }) {
  const hasPrice = item.price !== null && item.price !== undefined;
  const price = Number(item.price);
  const capacity = guestRange(item.min_guests, item.max_guests);
  const inclusions = (Array.isArray(item.inclusions) ? item.inclusions : []).map((line) => line.trim()).filter(Boolean);

  return (
    <li className="grid gap-x-12 gap-y-6 border-b border-line-strong py-10 lg:grid-cols-[minmax(0,1fr)_17rem]">
      <div>
        <h3 className="flex flex-wrap items-center gap-3 font-serif text-[1.75rem] leading-tight text-espresso">
          {item.name}
          {item.is_sample ? <SampleBadge /> : null}
        </h3>
        {capacity ? <p className="mt-2 text-[15px] text-charcoal">{capacity}</p> : null}
        {paragraphs(item.description).map((paragraph, index) => (
          <p key={index} className="mt-4 max-w-[60ch] text-base leading-relaxed text-muted">
            {paragraph}
          </p>
        ))}
        {inclusions.length > 0 ? (
          <div className="mt-6">
            <h4 className="text-[15px] font-semibold text-charcoal">Included</h4>
            <ul className="mt-3 grid gap-x-10 gap-y-2 sm:grid-cols-2">
              {inclusions.map((line, index) => (
                <li key={`${line}-${index}`} className="flex gap-2.5 text-[15px] leading-relaxed text-charcoal">
                  <Check className="mt-1 size-4 shrink-0 text-gold-deep" aria-hidden />
                  {line}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
      <div className="lg:text-right">
        {hasPrice && Number.isFinite(price) ? (
          <p className="text-charcoal">
            <span className="text-[1.75rem] font-medium leading-none">{formatPeso(price, { whole: Number.isInteger(price) })}</span>
            <span className="ml-2 text-[15px] text-muted">{priceBasisLabels[item.price_basis] ?? ""}</span>
          </p>
        ) : (
          <p className="text-xl font-medium text-charcoal">Price on request</p>
        )}
        <Button asChild className="mt-5">
          <Link to={inquiryLink(event, item.id)}>
            Inquire about this package<span className="sr-only">: {item.name}</span>
          </Link>
        </Button>
      </div>
    </li>
  );
}

export default function EventDetailPage() {
  const { slug = "" } = useParams();
  const { eventTypes, isPending, isError, error, refetch } = useSiteEventTypes();
  const packages = useEventPackages({ activeOnly: true });
  const event = eventTypes.find((item) => item.slug === slug);
  useDocumentTitle(event ? event.name : isPending ? "Events" : "Event not found");

  if (isPending) return <SectionLoading label="Loading event" className="min-h-[60vh]" />;
  if (isError) {
    return (
      <div className="container-site py-24">
        <SectionError error={error} onRetry={refetch} title="This event could not be loaded" />
      </div>
    );
  }
  if (!event) {
    return (
      <NotFound
        title="This event page could not be found"
        message="It may have been renamed or is no longer offered. All current celebrations are listed on the events page."
      />
    );
  }

  const eventPackages = (packages.data ?? []).filter((item) => item.event_type_id === event.id);
  const capacity = guestRange(event.min_guests, event.max_guests);
  const description = paragraphs(event.description);
  const others = eventTypes.filter((item) => item.id !== event.id);

  return (
    <>
      <header className="container-site pb-10 pt-10 sm:pt-14 lg:pb-14 lg:pt-20">
        <nav aria-label="Breadcrumb">
          <TextLink to="/events" className="text-muted">
            Events and celebrations
          </TextLink>
        </nav>
        <h1 className="display mt-5 text-[clamp(2.6rem,6.4vw,5.25rem)] text-espresso">{event.name}</h1>
        {event.summary ? (
          <p className="mt-5 max-w-[44ch] font-serif text-[clamp(1.3rem,2.2vw,1.75rem)] leading-snug text-walnut-soft">
            {event.summary}
          </p>
        ) : null}
      </header>

      <div className="container-site">
        <Photo src={eventImage(event)} alt="" ratio="aspect-[3/2] lg:aspect-[21/9]" priority />
      </div>

      <section className="container-site grid gap-10 py-16 lg:grid-cols-12 lg:gap-16 lg:py-24">
        <div className="space-y-5 lg:col-span-7">
          {description.length > 0 ? (
            description.map((paragraph, index) => (
              <p key={index} className="max-w-[60ch] text-lg leading-relaxed text-charcoal">
                {paragraph}
              </p>
            ))
          ) : (
            <p className="max-w-[60ch] text-lg leading-relaxed text-muted">
              Tell us about the occasion you have in mind and our team will help you plan it.
            </p>
          )}
        </div>
        <aside className="lg:col-span-4 lg:col-start-9">
          {capacity ? (
            <dl>
              <dt className="text-[13px] text-muted">Guest capacity</dt>
              <dd className="mt-1 font-serif text-2xl text-espresso">{capacity}</dd>
            </dl>
          ) : null}
          <Button asChild size="lg" className={capacity ? "mt-7" : undefined}>
            <Link to={inquiryLink(event)}>Send an inquiry</Link>
          </Button>
          <p className="mt-4 max-w-[36ch] text-[15px] leading-relaxed text-muted">
            An inquiry is a reservation request. It stays pending until our team confirms the date with you.
          </p>
        </aside>
      </section>

      <section className="bg-sand" aria-labelledby="packages-heading">
        <div className="container-site py-16 lg:py-24">
          <Reveal>
            <h2 id="packages-heading" className="display text-[clamp(1.9rem,3.8vw,3.1rem)] text-espresso">
              Packages
            </h2>
          </Reveal>
          {packages.isPending ? (
            <SectionLoading label="Loading packages" className="mt-6" />
          ) : packages.isError ? (
            <SectionError
              error={packages.error}
              onRetry={() => void packages.refetch()}
              title="The packages could not be loaded"
              className="mt-8"
            />
          ) : eventPackages.length === 0 ? (
            <QuietNote
              className="mt-8"
              title="Packages are arranged with our events team"
              action={
                <Button asChild size="lg">
                  <Link to={inquiryLink(event)}>Send an inquiry</Link>
                </Button>
              }
            >
              There are no listed packages for {event.name.toLowerCase()} yet. Send an inquiry with your date and number
              of guests, and our team will reply with what is available.
            </QuietNote>
          ) : (
            <ul className="mt-6 border-t border-line-strong">
              {eventPackages.map((item) => (
                <PackageEntry key={item.id} item={item} event={event} />
              ))}
            </ul>
          )}
        </div>
      </section>

      {others.length > 0 ? (
        <section className="container-site py-16 lg:py-24" aria-labelledby="other-events-heading">
          <h2 id="other-events-heading" className="display text-[clamp(1.6rem,3vw,2.4rem)] text-espresso">
            Other celebrations
          </h2>
          <ul className="mt-6 flex flex-wrap gap-x-9 gap-y-3">
            {others.map((item) => (
              <li key={item.id}>
                <Link
                  to={`/events/${item.slug}`}
                  className="link-quiet pb-0.5 font-serif text-xl text-espresso hover:text-gold-deep"
                >
                  {item.name}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <ReserveBand
        heading="Ready to start planning?"
        body="Send an inquiry with your date and number of guests. It stays pending until our team confirms it."
        actionLabel="Send an inquiry"
        to={inquiryLink(event)}
      />
    </>
  );
}
