import { Link } from "react-router";
import { eventImage, guestRange, useSiteEventTypes } from "@/components/site/content";
import {
  ContentNotice,
  PageIntro,
  QuietNote,
  ReserveBand,
  Reveal,
  SectionError,
  SectionLoading,
  TextLink,
} from "@/components/site/parts";
import { Button } from "@/components/ui/button";
import { useEventPackages, useSiteContent } from "@/features/content/api";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { stockImages } from "@/lib/constants";
import { cn, plural } from "@/lib/utils";

export default function EventsPage() {
  useDocumentTitle("Events and celebrations");
  const { content } = useSiteContent();
  const { eventTypes, isPending, isError, error, refetch } = useSiteEventTypes();
  const packages = useEventPackages({ activeOnly: true });

  const packageCounts = new Map<string, number>();
  for (const item of packages.data ?? []) {
    packageCounts.set(item.event_type_id, (packageCounts.get(item.event_type_id) ?? 0) + 1);
  }

  return (
    <>
      <ContentNotice />
      <PageIntro heading={content.events_intro.heading} body={content.events_intro.body} />

      <div className="container-site pb-20 lg:pb-28">
        {isPending ? (
          <SectionLoading label="Loading events" />
        ) : isError ? (
          <SectionError error={error} onRetry={refetch} title="The events could not be loaded" />
        ) : eventTypes.length === 0 ? (
          <QuietNote
            title="Our events pages are being prepared"
            action={
              <Button asChild size="lg">
                <Link to="/reserve?type=event">Send an event inquiry</Link>
              </Button>
            }
          >
            Details of the celebrations we host will be listed here. In the meantime, tell us what you are planning and
            our team will take it from there.
          </QuietNote>
        ) : (
          <ul className="space-y-16 lg:space-y-28">
            {eventTypes.map((event, index) => {
              const flipped = index % 2 === 1;
              const capacity = guestRange(event.min_guests, event.max_guests);
              const count = packageCounts.get(event.id) ?? 0;
              return (
                <li key={event.id}>
                  <Reveal>
                    <article className="grid items-center gap-8 lg:grid-cols-12 lg:gap-16">
                      <Link
                        to={`/events/${event.slug}`}
                        tabIndex={-1}
                        aria-hidden
                        className={cn(
                          "group block overflow-hidden bg-beige",
                          flipped ? "aspect-[4/3] lg:order-2 lg:col-span-5 lg:col-start-8 lg:aspect-[4/5]" : "aspect-[3/2] lg:col-span-7",
                        )}
                      >
                        <img
                          src={eventImage(event)}
                          alt=""
                          loading={index === 0 ? "eager" : "lazy"}
                          decoding="async"
                          className="size-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.03]"
                        />
                      </Link>
                      <div className={cn(flipped ? "lg:order-1 lg:col-span-6" : "lg:col-span-5")}>
                        <h2 className="display text-[clamp(2rem,4.2vw,3.4rem)] text-espresso">
                          <Link to={`/events/${event.slug}`} className="transition-colors duration-300 hover:text-gold-deep">
                            {event.name}
                          </Link>
                        </h2>
                        {event.summary ? (
                          <p className="mt-4 max-w-[46ch] text-lg leading-relaxed text-muted">{event.summary}</p>
                        ) : null}
                        {capacity || count > 0 ? (
                          <p className="mt-4 text-[15px] text-charcoal">
                            {[capacity, count > 0 ? plural(count, "package") : null].filter(Boolean).join(" · ")}
                          </p>
                        ) : null}
                        <div className="mt-7 flex flex-wrap items-center gap-x-7 gap-y-3">
                          <TextLink to={`/events/${event.slug}`}>
                            {count > 0 ? "See details and packages" : "See details"}
                            <span className="sr-only"> for {event.name}</span>
                          </TextLink>
                          <TextLink to={`/reserve?type=event&event=${encodeURIComponent(event.slug)}`} className="text-charcoal">
                            Send an inquiry<span className="sr-only"> about {event.name}</span>
                          </TextLink>
                        </div>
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
        body="Send an event inquiry with your date and number of guests. It stays pending until our team confirms it."
        actionLabel="Send an event inquiry"
        to="/reserve?type=event"
        image={stockImages.events}
      />
    </>
  );
}
