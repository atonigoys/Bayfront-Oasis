import { Check } from "lucide-react";
import { Link, useParams } from "react-router";
import { actions, eventImage, guestRange, useSiteEventTypes } from "@/components/site/content";
import { paragraphs, Photo, ReserveBand, Reveal, SectionError, SectionLoading, TextLink } from "@/components/site/parts";
import { Button } from "@/components/ui/button";
import { SampleBadge } from "@/components/ui/display";
import { useEventPackages } from "@/features/content/api";
import { usePageMeta } from "@/hooks/usePageMeta";
import { leadLayouts, pageHeads } from "@/lib/seo";
import { priceBasisLabels } from "@/lib/constants";
import { formatPeso } from "@/lib/money";
import { responsiveImage } from "@/lib/responsive";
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
        <h3 className="flex flex-wrap items-center gap-3 font-serif text-[2rem] font-light leading-tight text-espresso">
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
            <span className="tnum font-serif text-[2rem] leading-none text-espresso">{formatPeso(price, { whole: Number.isInteger(price) })}</span>
            <span className="ml-2 text-[15px] text-muted">{priceBasisLabels[item.price_basis] ?? ""}</span>
          </p>
        ) : (
          <p className="font-serif text-2xl text-espresso">Price on request</p>
        )}
        <Button asChild variant="gold" className="mt-5">
          <Link to={inquiryLink(event, item.id)}>
            {actions.event.label}<span className="sr-only"> with the {item.name} package</span>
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
  usePageMeta({
    ...(event ? pageHeads.event(event) : { title: isPending ? "Events" : "Event not found", description: null }),
    // An address for an event that does not exist should not be listed by search engines.
    noindex: !isPending && !isError && !event,
  });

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
      <header className="container-site pb-10 pt-10 sm:pt-14 lg:pb-16 lg:pt-24">
        <nav aria-label="Breadcrumb">
          <TextLink to="/events" className="text-muted">
            Events and celebrations
          </TextLink>
        </nav>
        <h1 className="display mt-6 text-[clamp(2.6rem,6.4vw,5.5rem)] font-light tracking-[-0.015em] text-espresso">{event.name}</h1>
        {event.summary ? (
          <p className="mt-6 max-w-[44ch] font-serif text-[clamp(1.3rem,2.2vw,1.75rem)] font-light leading-snug text-gold-deep">
            {event.summary}
          </p>
        ) : null}
      </header>

      <div className="container-site">
        <Photo src={eventImage(event)} alt="" ratio="aspect-[3/2] lg:aspect-[21/9]" priority sizes={leadLayouts.event.wideSizes} className="shadow-[0_50px_80px_-50px_rgb(40_21_9/0.55)]" imageClassName="animate-settle" />
      </div>

      <section className="container-site grid gap-12 py-20 lg:grid-cols-12 lg:gap-16 lg:py-32">
        <div className="space-y-5 lg:col-span-7">
          {description.length > 0 ? (
            description.map((paragraph, index) => (
              <p key={index} className="max-w-[60ch] text-lg leading-[1.75] text-charcoal lg:text-[1.1875rem]">
                {paragraph}
              </p>
            ))
          ) : (
            <p className="max-w-[60ch] text-lg leading-relaxed text-muted">
              Tell us about the occasion you have in mind and our team will help you plan it.
            </p>
          )}
        </div>
        <aside className="border-t border-line-strong pt-8 lg:col-span-4 lg:col-start-9">
          {capacity ? (
            <dl>
              <dt className="text-[13px] text-muted">Guest capacity</dt>
              <dd className="mt-1 font-serif text-[1.75rem] font-light leading-snug text-espresso">{capacity}</dd>
            </dl>
          ) : null}
          <Button asChild variant="gold" size="lg" className={capacity ? "mt-7" : undefined}>
            <Link to={inquiryLink(event)}>{actions.event.label}</Link>
          </Button>
          <p className="mt-4 max-w-[36ch] text-[15px] leading-relaxed text-muted">
            An inquiry is a reservation request. It stays pending until our team confirms the date with you.
          </p>
        </aside>
      </section>

      {/* The section appears only once the event has packages to list. */}
      {packages.isError || eventPackages.length > 0 ? (
        <section className="bg-sand" aria-labelledby="packages-heading">
          <div className="container-site py-20 lg:py-32">
            <Reveal>
              <h2 id="packages-heading" className="display text-[clamp(2.1rem,4.6vw,3.9rem)] font-light tracking-[-0.015em] text-espresso">
                Packages
              </h2>
            </Reveal>
            {packages.isError ? (
              <SectionError
                error={packages.error}
                onRetry={() => void packages.refetch()}
                title="The packages could not be loaded"
                className="mt-8"
              />
            ) : (
              <ul className="mt-6 border-t border-line-strong">
                {eventPackages.map((item) => (
                  <PackageEntry key={item.id} item={item} event={event} />
                ))}
              </ul>
            )}
          </div>
        </section>
      ) : null}

      {others.length > 0 ? (
        <section className="container-site py-20 lg:py-32" aria-labelledby="other-events-heading">
          <h2 id="other-events-heading" className="display text-[clamp(1.75rem,3.4vw,2.75rem)] font-light tracking-[-0.015em] text-espresso">
            Other celebrations
          </h2>
          <ul className="mt-9 grid grid-cols-2 gap-x-4 gap-y-9 sm:grid-cols-3 lg:grid-cols-5 lg:gap-x-6">
            {others.map((item) => (
              <li key={item.id}>
                <Link to={`/events/${item.slug}`} className="group block">
                  <span className="block aspect-[4/5] overflow-hidden bg-beige">
                    <img
                      {...responsiveImage(eventImage(item), "(min-width: 1024px) 20vw, (min-width: 640px) 33vw, 50vw")}
                      alt=""
                      loading="lazy"
                      decoding="async"
                      className="size-full object-cover transition-transform duration-[1200ms] ease-out-quart group-hover:scale-[1.04]"
                    />
                  </span>
                  <span className="mt-4 block font-serif text-xl font-light leading-snug text-espresso transition-colors duration-300 group-hover:text-gold-deep">
                    {item.name}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <ReserveBand
        heading="Ready to start planning?"
        body="Give us the date and the number of guests, and our events team will take it from there."
        actionLabel={actions.event.label}
        to={inquiryLink(event)}
      />
    </>
  );
}
