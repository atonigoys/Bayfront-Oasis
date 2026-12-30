import * as React from "react";
import { Link } from "react-router";
import { eventImage, useContactInfo, useSiteEventTypes } from "@/components/site/content";
import {
  accent,
  ContactDetails,
  Photo,
  ReserveBand,
  Reveal,
  SectionError,
  SectionLoading,
  TextLink,
} from "@/components/site/parts";
import { Button } from "@/components/ui/button";
import { useGallery, useMenu, useSiteContent, useTestimonials } from "@/features/content/api";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { BRAND, stockImages } from "@/lib/constants";
import { mapLinks } from "@/lib/maps";
import { formatPeso } from "@/lib/money";
import { cn } from "@/lib/utils";
import type { EventType } from "@/types/domain";

const sectionHeading = "display text-[clamp(2rem,4.4vw,3.6rem)]";

/** Darkens the photograph at the top (behind the navigation) and at the foot (behind the name). */
const heroScrim = [
  // An even warm tint over the whole photograph, so the lettering never sits on a bright patch.
  "linear-gradient(rgb(28 14 5 / 0.22), rgb(28 14 5 / 0.22))",
  // Deeper on the side the headline is set on.
  "linear-gradient(90deg, rgb(28 14 5 / 0.5) 0%, rgb(28 14 5 / 0.18) 55%, rgb(28 14 5 / 0) 100%)",
  "linear-gradient(180deg, rgb(28 14 5 / 0.66) 0%, rgb(28 14 5 / 0.2) 22%, rgb(28 14 5 / 0.34) 44%, rgb(28 14 5 / 0.8) 76%, rgb(28 14 5 / 0.94) 100%)",
].join(", ");

function Hero() {
  const { content } = useSiteContent();
  const hero = content.home_hero;
  return (
    <section className="relative isolate -mt-[var(--header-h)] flex min-h-svh flex-col justify-end overflow-hidden bg-espresso text-ivory">
      <img
        src={hero.image_url || stockImages.hero}
        alt=""
        fetchPriority="high"
        decoding="async"
        className="absolute inset-0 -z-20 size-full object-cover"
      />
      <div className="absolute inset-0 -z-10" style={{ backgroundImage: heroScrim }} aria-hidden />
      <div className="container-site pb-10 pt-[calc(var(--header-h)+5rem)] sm:pb-14 lg:pb-16">
        <h1 className="flex max-w-[20rem] animate-reveal items-center gap-[3%] sm:max-w-[26rem] lg:max-w-[32rem]">
          <img src={BRAND.emblem} alt="" width={160} height={160} className="aspect-square w-[16%] shrink-0" />
          <img
            src={BRAND.wordmarkLight}
            alt={hero.title.trim() || BRAND.name}
            width={1400}
            height={272}
            fetchPriority="high"
            className="h-auto min-w-0 flex-1 drop-shadow-[0_2px_10px_rgb(28_14_5/0.35)]"
          />
        </h1>
        <div
          className="mt-6 grid animate-reveal gap-8 lg:mt-9 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end lg:gap-14"
          style={{ animationDelay: "140ms" }}
        >
          <div>
            <p className="display max-w-[19ch] text-[clamp(2.4rem,5.4vw,4.75rem)] drop-shadow-[0_2px_14px_rgb(28_14_5/0.35)]">
              {accent(hero.tagline, "dark")}
            </p>
            <p className="mt-5 max-w-[44ch] text-lg leading-relaxed text-ivory/90 lg:text-xl">{hero.description}</p>
          </div>
          <div className="flex flex-col gap-3 sm:flex-row lg:pb-1">
            {/* Gold always means "reserve", here and in the navigation. */}
            <Button asChild variant="outline-light" size="xl">
              <Link to="/about">{hero.primary_label}</Link>
            </Button>
            <Button asChild variant="gold" size="xl">
              <Link to="/reserve">{hero.secondary_label}</Link>
            </Button>
          </div>
        </div>
      </div>
    </section>
  );
}

function Introduction() {
  const { content } = useSiteContent();
  const intro = content.home_intro;
  return (
    <section className="container-site grid items-center gap-12 py-20 lg:grid-cols-12 lg:gap-16 lg:py-32">
      <Reveal className="lg:col-span-7">
        <h2 className={cn(sectionHeading, "max-w-[20ch] text-espresso")}>{accent(intro.heading)}</h2>
        <p className="mt-7 max-w-[54ch] text-lg leading-relaxed text-muted">{intro.body}</p>
        <p className="mt-8">
          <TextLink to="/about">Read more about us</TextLink>
        </p>
      </Reveal>
      <Reveal className="lg:col-span-5" delay={120}>
        <Photo src={intro.image_url || stockImages.intro} alt="" ratio="aspect-[4/5]" />
      </Reveal>
    </section>
  );
}

/** The celebrations as a list of names; the photograph beside it follows the one in focus. */
function CelebrationsList({ events }: { events: EventType[] }) {
  const [active, setActive] = React.useState(0);
  return (
    <div className="mt-12 grid gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:gap-16">
      <div className="hidden lg:block">
        <div className="sticky top-[calc(var(--header-h)+2rem)] aspect-[4/5] overflow-hidden bg-beige">
          {events.map((event, index) => (
            <img
              key={event.id}
              src={eventImage(event)}
              alt=""
              loading="lazy"
              decoding="async"
              className={cn(
                "absolute inset-0 size-full object-cover transition-opacity duration-500",
                index === active ? "opacity-100" : "opacity-0",
              )}
            />
          ))}
        </div>
      </div>
      <ul className="border-t border-line-strong">
        {events.map((event, index) => (
          <li key={event.id} className="border-b border-line-strong">
            <Link
              to={`/events/${event.slug}`}
              onMouseEnter={() => setActive(index)}
              onFocus={() => setActive(index)}
              className="group flex items-center gap-5 py-5 lg:py-7"
            >
              <Photo
                src={eventImage(event)}
                alt=""
                ratio="aspect-[4/3]"
                className="w-24 shrink-0 sm:w-32 lg:hidden"
              />
              <span className="min-w-0">
                <span
                  className={cn(
                    "display block text-[clamp(1.5rem,3.1vw,2.6rem)] transition-colors duration-300",
                    index === active ? "text-espresso lg:text-gold-deep" : "text-espresso",
                    "group-hover:text-gold-deep",
                  )}
                >
                  {event.name}
                </span>
                {event.summary ? (
                  <span className="mt-1.5 block max-w-[52ch] text-[15px] leading-relaxed text-muted">{event.summary}</span>
                ) : null}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Celebrations() {
  const { content } = useSiteContent();
  const { eventTypes, isPending, isError, error, refetch } = useSiteEventTypes();
  if (!isPending && !isError && eventTypes.length === 0) return null;
  return (
    <section className="bg-sand">
      <div className="container-site py-20 lg:py-28">
        <Reveal className="flex flex-wrap items-end justify-between gap-x-10 gap-y-4">
          <h2 className={cn(sectionHeading, "max-w-[18ch] text-espresso")}>{accent(content.events_intro.home_heading || content.events_intro.heading)}</h2>
          <TextLink to="/events" className="mb-2">
            All events and celebrations
          </TextLink>
        </Reveal>
        {isPending ? (
          <SectionLoading label="Loading celebrations" className="mt-10" />
        ) : isError ? (
          <SectionError error={error} onRetry={refetch} title="The celebrations could not be loaded" className="mt-10" />
        ) : (
          <>
            <CelebrationsList events={eventTypes} />
            <Reveal className="mt-12 flex flex-col gap-x-10 gap-y-5 border-t border-line-strong pt-10 sm:flex-row sm:items-center sm:justify-between lg:mt-16">
              <p className="max-w-[44ch] font-serif text-[clamp(1.35rem,2.2vw,1.75rem)] leading-snug text-espresso">
                Tell us the date and the number of guests. Our team takes it from there.
              </p>
              <Button asChild size="xl" className="shrink-0">
                <Link to="/reserve?type=event">Plan Your Celebration With Us</Link>
              </Button>
            </Reveal>
          </>
        )}
      </div>
    </section>
  );
}

function Dining() {
  const { content } = useSiteContent();
  const menu = useMenu({ publicOnly: true });
  const featured = (menu.data ?? [])
    .flatMap((category) => category.products)
    .filter((product) => product.is_available)
    .slice(0, 4);
  const ownImage = content.dining_intro.image_url;

  return (
    <section className="bg-espresso text-ivory">
      <div className="container-site grid items-center gap-14 py-20 lg:grid-cols-12 lg:gap-16 lg:py-32">
        <Reveal className="relative lg:col-span-6">
          <Photo src={ownImage || stockImages.dining} alt="" ratio="aspect-[4/3]" className="bg-walnut" />
          {ownImage ? null : (
            <Photo
              src={stockImages.diningPlate}
              alt=""
              ratio="aspect-[3/4]"
              className="absolute -bottom-10 right-5 hidden w-[36%] border-[10px] border-espresso bg-walnut sm:block"
            />
          )}
        </Reveal>
        <Reveal className="lg:col-span-5 lg:col-start-8" delay={120}>
          <h2 className={cn(sectionHeading, "text-ivory")}>{accent(content.dining_intro.heading, "dark")}</h2>
          <p className="mt-6 max-w-[48ch] text-lg leading-relaxed text-ivory/80">{content.about.dining}</p>
          {featured.length > 0 ? (
            <ul className="mt-8 max-w-md border-t border-ivory/20">
              {featured.map((product) => (
                <li key={product.id} className="flex items-baseline justify-between gap-6 border-b border-ivory/20 py-3">
                  <span className="font-serif text-xl">{product.name}</span>
                  <span className="shrink-0 text-[15px] text-ivory/80">{formatPeso(product.price)}</span>
                </li>
              ))}
            </ul>
          ) : null}
          <div className="mt-9 flex flex-wrap items-center gap-x-7 gap-y-4">
            <Button asChild variant="gold" size="lg">
              <Link to="/dining">See Our Menu</Link>
            </Button>
            <Link to="/reserve?type=dining" className="link-quiet pb-0.5 text-[15px] font-medium text-ivory">
              Reserve a table
            </Link>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

interface Frame {
  src: string;
  alt: string;
}

const frameLayout = [
  "col-span-2 aspect-[3/2] lg:col-span-7 lg:row-start-1 lg:aspect-auto",
  "aspect-[4/5] lg:col-span-5 lg:row-span-2 lg:aspect-auto",
  "aspect-[4/5] lg:col-span-4 lg:row-start-2 lg:aspect-auto",
  "col-span-2 aspect-[3/2] lg:col-span-3 lg:row-start-2 lg:aspect-auto",
];

function Photographs() {
  const { content } = useSiteContent();
  const gallery = useGallery({ publishedOnly: true });
  const published = gallery.data ?? [];
  const fromGallery = published.length > 0;

  // The venue's own photographs once there are any; until then, the bundled set as atmosphere.
  const frames: Frame[] = fromGallery
    ? published.slice(0, 4).map((image) => ({ src: image.image_url, alt: image.caption || "" }))
    : [stockImages.shore, stockImages.about, stockImages.bayMorning, stockImages.aboutSecondary].map((src) => ({
        src,
        alt: "",
      }));

  return (
    <section className="container-site py-20 lg:py-28">
      <Reveal className="flex flex-wrap items-end justify-between gap-x-10 gap-y-4">
        <div>
          <h2 className={cn(sectionHeading, "text-espresso")}>{fromGallery ? accent(content.gallery_intro.heading) : "By the water"}</h2>
          {fromGallery && content.gallery_intro.body ? (
            <p className="mt-4 max-w-[52ch] text-lg leading-relaxed text-muted">{content.gallery_intro.body}</p>
          ) : null}
        </div>
        {fromGallery ? (
          <TextLink to="/gallery" className="mb-2">
            Open the gallery
          </TextLink>
        ) : null}
      </Reveal>
      <Reveal className="mt-10 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-12 lg:grid-rows-[21rem_17rem]">
        {frames.map((frame, index) => (
          <div key={`${frame.src}-${index}`} className={cn("overflow-hidden bg-beige", frameLayout[index])}>
            <img src={frame.src} alt={frame.alt} loading="lazy" decoding="async" className="size-full object-cover" />
          </div>
        ))}
      </Reveal>
    </section>
  );
}

function GuestWords() {
  const testimonials = useTestimonials({ publishedOnly: true });
  const quotes = (testimonials.data ?? []).filter((t) => t.quote.trim()).slice(0, 3);
  if (quotes.length === 0) return null;
  const [first, ...rest] = quotes;
  return (
    <section className="bg-sand">
      <div className="container-site py-20 lg:py-28">
        <h2 className="sr-only">From our guests</h2>
        <Reveal>
          <figure>
            <blockquote className="display max-w-[26ch] text-[clamp(1.75rem,3.6vw,3rem)] text-espresso">
              “{first.quote.trim()}”
            </blockquote>
            <figcaption className="mt-6 text-[15px] text-charcoal">
              {first.author_name}
              {first.author_detail ? <span className="text-muted"> · {first.author_detail}</span> : null}
            </figcaption>
          </figure>
        </Reveal>
        {rest.length > 0 ? (
          <div className="mt-14 grid gap-10 md:grid-cols-2 lg:max-w-4xl">
            {rest.map((quote) => (
              <figure key={quote.id}>
                <blockquote className="font-serif text-xl leading-relaxed text-espresso">“{quote.quote.trim()}”</blockquote>
                <figcaption className="mt-3 text-[15px] text-charcoal">
                  {quote.author_name}
                  {quote.author_detail ? <span className="text-muted"> · {quote.author_detail}</span> : null}
                </figcaption>
              </figure>
            ))}
          </div>
        ) : null}
      </div>
    </section>
  );
}

const reservingSteps = [
  {
    title: "Send a request",
    body: "Choose a table or an event, then give your date, preferred time, number of guests and contact details.",
  },
  {
    title: "Our team confirms",
    body: "Each request is reviewed by our team. It stays pending until they confirm it.",
  },
  {
    title: "Check the status",
    body: "You receive a reference. Use it with your email or phone number to see where your request stands.",
  },
];

function HowReservingWorks() {
  return (
    <section className="container-site grid gap-12 py-20 lg:grid-cols-12 lg:gap-16 lg:py-28">
      <Reveal className="lg:col-span-5">
        <h2 className={cn(sectionHeading, "text-espresso")}>How reserving works</h2>
      </Reveal>
      <Reveal className="lg:col-span-6 lg:col-start-7" delay={120}>
        <ol className="space-y-9">
          {reservingSteps.map((step, index) => (
            <li key={step.title} className="grid grid-cols-[2.75rem_minmax(0,1fr)] gap-x-3">
              <span className="font-serif text-[2rem] leading-none text-gold-deep" aria-hidden>
                {index + 1}
              </span>
              <div>
                <h3 className="font-serif text-2xl leading-tight text-espresso">{step.title}</h3>
                <p className="mt-2 max-w-[46ch] text-base leading-relaxed text-muted">{step.body}</p>
              </div>
            </li>
          ))}
        </ol>
      </Reveal>
    </section>
  );
}

function Visit() {
  const { content } = useSiteContent();
  const contact = useContactInfo();
  const map = mapLinks(contact.mapUrl, BRAND.name);
  return (
    <section className="bg-sand">
      <div className="container-site grid gap-12 py-20 lg:grid-cols-12 lg:gap-16 lg:py-28">
        <Reveal className="lg:col-span-6">
          <h2 className={cn(sectionHeading, "text-espresso")}>{accent(content.contact_intro.heading)}</h2>
          {contact.hasAny ? (
            <p className="mt-6 max-w-[50ch] text-lg leading-relaxed text-muted">{content.contact_intro.body}</p>
          ) : (
            <p className="mt-6 max-w-[50ch] text-lg leading-relaxed text-muted">
              Our address, contact numbers and opening hours will be listed here. Until then, send a reservation request
              online and include a number or email we can reach you on.
            </p>
          )}
          <div className="mt-8 flex flex-wrap items-center gap-x-7 gap-y-4">
            {map ? (
              <Button asChild size="lg">
                <a href={map.directionsUrl} target="_blank" rel="noopener noreferrer">
                  Get Directions
                </a>
              </Button>
            ) : null}
            <TextLink to="/contact">See all contact details</TextLink>
          </div>
        </Reveal>
        {contact.hasAny ? (
          <Reveal className="lg:col-span-5 lg:col-start-8" delay={120}>
            <ContactDetails info={contact} />
          </Reveal>
        ) : null}
        {map ? (
          <Reveal className="lg:col-span-12">
            <iframe
              src={map.embedUrl}
              title={`Map showing ${BRAND.name}`}
              loading="lazy"
              referrerPolicy="no-referrer-when-downgrade"
              className="block h-[20rem] w-full border border-line-strong bg-beige sm:h-[24rem]"
            />
          </Reveal>
        ) : null}
      </div>
    </section>
  );
}

export default function HomePage() {
  useDocumentTitle(null);
  return (
    <>
      <Hero />
      <Introduction />
      <Celebrations />
      <Dining />
      <Photographs />
      <GuestWords />
      <Visit />
      <HowReservingWorks />
      <ReserveBand />
    </>
  );
}
