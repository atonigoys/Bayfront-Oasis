import { Link } from "react-router";
import { actions, eventImage, guestRange, useSiteEventTypes } from "@/components/site/content";
import {
  ContentNotice,
  PageHero,
  QuietNote,
  ReserveBand,
  Reveal,
  SectionError,
  SectionLoading,
  TextLink,
} from "@/components/site/parts";
import { Button } from "@/components/ui/button";
import { useEventPackages, useSiteContent } from "@/features/content/api";
import { usePageMeta } from "@/hooks/usePageMeta";
import { pageHeads } from "@/lib/seo";
import { stockImages } from "@/lib/constants";
import { responsiveImage } from "@/lib/responsive";
import { cn, plural } from "@/lib/utils";

export default function EventsPage() {
  const { content } = useSiteContent();
  usePageMeta(pageHeads.events(content));
  const { eventTypes, isPending, isError, error, refetch } = useSiteEventTypes();
  const packages = useEventPackages({ activeOnly: true });

  const packageCounts = new Map<string, number>();
  for (const item of packages.data ?? []) {
    packageCounts.set(item.event_type_id, (packageCounts.get(item.event_type_id) ?? 0) + 1);
  }

  return (
    <>
      <PageHero
        heading={content.events_intro.heading}
        body={content.events_intro.body}
        image={content.events_intro.image_url || (isPending ? null : stockImages.events)}
      >
        <div className="mt-8">
          <Button asChild variant="gold" size="lg">
            <Link to={actions.event.to}>{actions.event.label}</Link>
          </Button>
        </div>
      </PageHero>
      <ContentNotice />

      <div className="container-site py-20 lg:py-36">
        {isPending ? (
          <SectionLoading label="Loading events" />
        ) : isError ? (
          <SectionError error={error} onRetry={refetch} title="The events could not be loaded" />
        ) : eventTypes.length === 0 ? (
          <QuietNote title="Our events pages are being prepared">
            Details of the celebrations we host will be listed here. In the meantime, tell us what you are planning and
            our team will take it from there.
          </QuietNote>
        ) : (
          <ul className="space-y-20 lg:space-y-36">
            {eventTypes.map((event, index) => {
              const flipped = index % 2 === 1;
              const capacity = guestRange(event.min_guests, event.max_guests);
              const count = packageCounts.get(event.id) ?? 0;
              return (
                <li key={event.id}>
                  <Reveal>
                    <article className="grid items-center gap-8 lg:grid-cols-12 lg:gap-20">
                      <Link
                        to={`/events/${event.slug}`}
                        tabIndex={-1}
                        aria-hidden
                        className={cn(
                          "group block overflow-hidden bg-beige shadow-[0_40px_70px_-45px_rgb(40_21_9/0.55)]",
                          flipped ? "aspect-[4/3] lg:order-2 lg:col-span-5 lg:col-start-8 lg:aspect-[4/5]" : "aspect-[3/2] lg:col-span-7",
                        )}
                      >
                        <img
                          {...responsiveImage(eventImage(event), flipped ? "(min-width: 1024px) 42vw, 100vw" : "(min-width: 1024px) 58vw, 100vw")}
                          alt=""
                          loading="lazy"
                          decoding="async"
                          className="size-full object-cover transition-transform duration-[1200ms] ease-out-quart group-hover:scale-[1.04]"
                        />
                      </Link>
                      <div className={cn(flipped ? "lg:order-1 lg:col-span-6" : "lg:col-span-5")}>
                        <h2 className="display text-[clamp(2.1rem,4.6vw,3.9rem)] font-light tracking-[-0.015em] text-espresso">
                          <Link to={`/events/${event.slug}`} className="transition-colors duration-300 hover:text-gold-deep">
                            {event.name}
                          </Link>
                        </h2>
                        {event.summary ? (
                          <p className="mt-5 max-w-[40ch] font-serif text-[1.35rem] font-light leading-snug text-gold-deep">{event.summary}</p>
                        ) : null}
                        {event.description ? (
                          <p className="mt-5 line-clamp-4 max-w-[50ch] text-[1.0625rem] leading-[1.75] text-muted">
                            {event.description}
                          </p>
                        ) : null}
                        {capacity || count > 0 ? (
                          <p className="mt-4 text-[15px] text-charcoal">
                            {[capacity, count > 0 ? plural(count, "package") : null].filter(Boolean).join(" · ")}
                          </p>
                        ) : null}
                        <p className="mt-8">
                          <TextLink to={`/events/${event.slug}`}>
                            {count > 0 ? "See details and packages" : "See details"}
                            <span className="sr-only"> for {event.name}</span>
                          </TextLink>
                        </p>
                      </div>
                    </article>
                  </Reveal>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <ReserveBand
        heading="Tell us what you are planning."
        body="Give us the date and the number of guests, and our events team will take it from there."
        actionLabel={actions.event.label}
        to={actions.event.to}
      />
    </>
  );
}
