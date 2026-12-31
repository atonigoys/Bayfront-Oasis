import * as React from "react";
import { Link } from "react-router";
import { actions, eventImage, useContactInfo, useSiteEventTypes } from "@/components/site/content";
import {
  accent,
  Photo,
  Reveal,
  SectionError,
  SectionLoading,
  TextLink,
} from "@/components/site/parts";
import { Button } from "@/components/ui/button";
import { useGallery, useMenu, useSiteContent, useTestimonials } from "@/features/content/api";
import { usePageMeta } from "@/hooks/usePageMeta";
import { BRAND, stockImages } from "@/lib/constants";
import { mapLinks } from "@/lib/maps";
import { formatPeso } from "@/lib/money";
import { cn } from "@/lib/utils";
import type { EventType } from "@/types/domain";

const sectionHeading = "display text-[clamp(2rem,4.4vw,3.6rem)]";

/** Darkens the photograph at the top (behind the navigation) and at the foot (behind the name). */
const heroScrim = [
  // An even warm tint over the whole photograph, so the lettering never sits on a bright patch.
  "linear-gradient(rgb(28 14 5 / 0.32), rgb(28 14 5 / 0.32))",
  // Deeper in the middle, where the centred headline is set.
  "radial-gradient(ellipse 95% 65% at 50% 55%, rgb(28 14 5 / 0.58) 0%, rgb(28 14 5 / 0.3) 60%, rgb(28 14 5 / 0) 100%)",
  "linear-gradient(180deg, rgb(28 14 5 / 0.66) 0%, rgb(28 14 5 / 0.24) 22%, rgb(28 14 5 / 0.3) 70%, rgb(28 14 5 / 0.62) 100%)",
].join(", ");

function Hero() {
  const { content } = useSiteContent();
  const hero = content.home_hero;
  return (
    <section className="relative isolate -mt-[var(--header-h)] flex min-h-svh flex-col justify-center overflow-hidden bg-espresso text-ivory">
      <img
        src={hero.image_url || stockImages.hero}
        alt=""
        fetchPriority="high"
        decoding="async"
        className="absolute inset-0 -z-20 size-full object-cover"
      />
      <div className="absolute inset-0 -z-10" style={{ backgroundImage: heroScrim }} aria-hidden />
      <div className="container-site flex flex-col items-center pb-14 pt-[calc(var(--header-h)+2.5rem)] text-center sm:pb-16">
        <h1 className="flex w-full max-w-[15rem] animate-reveal items-center sm:max-w-[18.5rem] lg:max-w-[25rem]">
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
          className="mt-7 flex animate-reveal flex-col items-center lg:mt-9"
          style={{ animationDelay: "140ms" }}
        >
          {/* Three short lines on a phone; two wide ones from a laptop up, so the headline fills the width. */}
          <p className="display max-w-[15ch] text-[clamp(2.4rem,5.6vw,6rem)] drop-shadow-[0_2px_14px_rgb(28_14_5/0.35)] lg:max-w-[26ch]">
            {accent(hero.tagline, "dark")}
          </p>
          <p className="mt-6 max-w-[44ch] text-lg leading-relaxed text-ivory/90 lg:mt-8 lg:max-w-[64ch] lg:text-[1.375rem]">
            {hero.description}
          </p>
          <div className="mt-9 flex w-full flex-col justify-center gap-3 sm:w-auto sm:flex-row lg:mt-11 lg:gap-4">
            {/* Gold always means "reserve", here and in the navigation. */}
            <Button asChild variant="gold" size="xl">
              <Link to={actions.table.to}>{hero.secondary_label}</Link>
            </Button>
            <Button asChild variant="outline-light" size="xl">
              <Link to="/about">{hero.primary_label}</Link>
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
          <CelebrationsList events={eventTypes} />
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
  const hasMenu = (menu.data ?? []).some((category) => category.products.length > 0);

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
          <p className="mt-6 max-w-[48ch] text-lg leading-relaxed text-ivory/80">
            {content.dining_intro.home_body?.trim() || content.dining_intro.body}
          </p>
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
          {hasMenu ? (
            <div className="mt-9">
              <Button asChild variant="gold" size="lg">
                <Link to="/dining">See Our Menu</Link>
              </Button>
            </div>
          ) : null}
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

/**
 * The close of the home page: how reserving works and the one button that starts it,
 * on the same photograph the other pages end with.
 */
function HowReservingWorks() {
  return (
    <section className="relative isolate overflow-hidden bg-espresso text-ivory">
      <img
        src={stockImages.bayBeach}
        alt=""
        loading="lazy"
        decoding="async"
        className="absolute inset-0 -z-10 size-full object-cover"
      />
      <div className="absolute inset-0 -z-10 bg-espresso-deep/80" aria-hidden />
      <div className="container-site py-20 sm:py-24 lg:py-28">
        <Reveal>
          <p className="text-[13px] font-semibold uppercase tracking-[0.18em] text-gold">Reserve in three steps</p>
          <h2 className={cn(sectionHeading, "mt-3 text-ivory")}>How reserving works</h2>
        </Reveal>
        <Reveal delay={120}>
          <ol className="mt-10 grid gap-4 md:grid-cols-3 lg:gap-5">
            {reservingSteps.map((step, index) => (
              <li key={step.title} className="flex gap-4 rounded-sm bg-ivory p-6 text-charcoal lg:p-7">
                <span
                  className="grid size-10 shrink-0 place-items-center rounded-full bg-gold text-base font-semibold text-espresso"
                  aria-hidden
                >
                  {index + 1}
                </span>
                <div>
                  <h3 className="font-serif text-2xl leading-tight text-espresso">{step.title}</h3>
                  <p className="mt-2 text-base leading-relaxed text-charcoal/85">{step.body}</p>
                </div>
              </li>
            ))}
          </ol>
          <div className="mt-9 flex flex-wrap items-center gap-4">
            <Button asChild variant="gold" size="xl">
              <Link to={actions.table.to}>{actions.table.label}</Link>
            </Button>
            <Button asChild variant="outline-light" size="xl">
              <Link to={actions.status.to}>{actions.status.label}</Link>
            </Button>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

/** A short pointer to the Contact page, which holds the address, numbers and directions. */
function Visit() {
  const contact = useContactInfo();
  const map = mapLinks(contact.mapUrl, BRAND.name);
  return (
    <section className="bg-sand">
      <div className="container-site py-20 lg:py-28">
        <Reveal className="flex flex-wrap items-end justify-between gap-x-10 gap-y-4">
          <div>
            <h2 className={cn(sectionHeading, "text-espresso")}>Find us by the bay</h2>
            <p className="mt-4 max-w-[52ch] text-lg leading-relaxed text-muted">
              Directions and the ways to reach our team are on the Contact page.
            </p>
          </div>
          <TextLink to="/contact" className="mb-2">
            Contact and directions
          </TextLink>
        </Reveal>
        {map ? (
          <Reveal className="mt-10">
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
  const { content } = useSiteContent();
  usePageMeta({ description: content.home_hero.description });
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
    </>
  );
}
