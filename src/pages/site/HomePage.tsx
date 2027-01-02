import * as React from "react";
import { Link } from "react-router";
import { actions, eventImage, useContactInfo, useSiteEventTypes } from "@/components/site/content";
import {
  accent,
  HeroPhoto,
  Photo,
  ReserveBand,
  Reveal,
  SectionError,
  SectionLoading,
  TextLink,
} from "@/components/site/parts";
import { Button } from "@/components/ui/button";
import { useGallery, useMenu, useSiteContent, useTestimonials } from "@/features/content/api";
import { usePageMeta } from "@/hooks/usePageMeta";
import { homeWordmark, leadLayouts, pageHeads } from "@/lib/seo";
import { BRAND, diningTableImage, firstUnused, stockImages } from "@/lib/constants";
import { formatPeso } from "@/lib/money";
import { responsiveImage } from "@/lib/responsive";
import { servedLeadImage } from "@/lib/served";
import { cn } from "@/lib/utils";
import type { EventType } from "@/types/domain";

/** Section headings on this page: the serif set light and a little closer, so large sizes stay fine. */
const sectionHeading = "display font-light tracking-[-0.015em] text-[clamp(2.1rem,4.6vw,3.9rem)]";

/**
 * Shades the photograph only where words sit on it: behind the navigation, behind the centred
 * name, and along the foot. The rest of the picture keeps its own light.
 */
const heroScrim = [
  // A light even tint, so a bright photograph still carries ivory lettering.
  "linear-gradient(rgb(20 10 4 / 0.2), rgb(20 10 4 / 0.2))",
  // Deeper in the middle, where the name and the headline are set.
  "radial-gradient(ellipse 78% 56% at 50% 50%, rgb(20 10 4 / 0.66) 0%, rgb(20 10 4 / 0.38) 52%, rgb(20 10 4 / 0) 100%)",
  "linear-gradient(180deg, rgb(20 10 4 / 0.7) 0%, rgb(20 10 4 / 0.1) 24%, rgb(20 10 4 / 0.08) 60%, rgb(20 10 4 / 0.82) 100%)",
].join(", ");

/** The line along the foot of the opening photograph: where the venue is, and the way back to a reservation. */
function HeroFoot() {
  const contact = useContactInfo();
  const place = contact.address?.replace(/\s*\n\s*/g, ", ") ?? null;
  return (
    <div className="container-site animate-reveal" style={{ animationDelay: "320ms" }}>
      <div className="flex items-center justify-center gap-x-10 border-t border-ivory/20 py-5 text-[14px] text-ivory/80 sm:justify-between">
        {place ? <p className="hidden min-w-0 truncate sm:block">{place}</p> : <span className="hidden sm:block" aria-hidden />}
        <Link to={actions.status.to} className="link-quiet shrink-0 pb-0.5 font-medium text-ivory">
          {actions.status.label}
        </Link>
      </div>
    </div>
  );
}

function Hero() {
  const { content, photo } = useSiteContent();
  const hero = content.home_hero;
  // Not known until the page copy has arrived; the dark ground holds its place until then.
  // Until then the photograph the served page named is shown, so a visitor arriving here (or
  // refreshing) sees it straight away and not an empty dark screen first.
  const heroImage = photo(hero.image_url, stockImages.hero) ?? servedLeadImage();
  return (
    <section className="relative isolate -mt-[var(--header-h)] flex min-h-svh flex-col overflow-hidden bg-espresso-deep text-ivory">
      {heroImage ? (
        <HeroPhoto
          src={heroImage}
          priority
          {...leadLayouts.home}
          className="absolute inset-0 -z-20 size-full animate-settle object-cover"
        />
      ) : null}
      <div className="absolute inset-0 -z-10" style={{ backgroundImage: heroScrim }} aria-hidden />
      <div className="container-site flex flex-1 flex-col items-center justify-center pb-12 pt-[calc(var(--header-h)+2.5rem)] text-center">
        <h1 className="flex w-full max-w-[17rem] animate-reveal items-center sm:max-w-[26rem] lg:max-w-[40rem]">
          <img
            {...responsiveImage(homeWordmark.src, homeWordmark.sizes)}
            alt={hero.title.trim() || BRAND.name}
            width={1400}
            height={272}
            fetchPriority="high"
            className="h-auto min-w-0 flex-1 drop-shadow-[0_2px_12px_rgb(20_10_4/0.4)]"
          />
        </h1>
        <div
          className="mt-8 flex animate-reveal flex-col items-center lg:mt-10"
          style={{ animationDelay: "160ms" }}
        >
          {/* The name leads; the line under it is set lighter and smaller, so the two do not compete. */}
          <p className="display max-w-[20ch] text-[clamp(1.6rem,2.7vw,2.75rem)] font-light tracking-[-0.01em] drop-shadow-[0_2px_14px_rgb(20_10_4/0.4)] sm:max-w-none">
            {accent(hero.tagline, "dark")}
          </p>
          <p className="mt-5 max-w-[44ch] text-[1.0625rem] leading-relaxed text-ivory/85 lg:mt-6 lg:max-w-[64ch] lg:text-lg">
            {hero.description}
          </p>
          <div className="mt-9 flex w-full flex-col justify-center gap-3 sm:w-auto sm:flex-row lg:mt-11 lg:gap-4">
            {/* Gold always means "reserve", here and in the navigation. */}
            <Button asChild variant="gold" size="xl" className="sm:min-w-[13rem]">
              <Link to={actions.table.to}>{hero.secondary_label}</Link>
            </Button>
            <Button asChild variant="outline-light" size="xl" className="sm:min-w-[13rem]">
              <Link to="/about">{hero.primary_label}</Link>
            </Button>
          </div>
        </div>
      </div>
      <HeroFoot />
    </section>
  );
}

function Introduction() {
  const { content, photo } = useSiteContent();
  const intro = content.home_intro;
  return (
    <section className="container-site grid items-center gap-12 py-24 lg:grid-cols-12 lg:gap-20 lg:py-40">
      <Reveal className="lg:col-span-6">
        <h2 className={cn(sectionHeading, "max-w-[18ch] text-espresso")}>{accent(intro.heading)}</h2>
        <p className="mt-8 max-w-[50ch] text-lg leading-[1.75] text-muted lg:text-[1.1875rem]">{intro.body}</p>
        <p className="mt-9">
          <TextLink to="/about">Read more about us</TextLink>
        </p>
      </Reveal>
      <Reveal className="lg:col-span-5 lg:col-start-8" delay={120}>
        <Photo
          src={photo(intro.image_url, stockImages.intro)}
          alt=""
          ratio="aspect-[4/5]"
          sizes="(min-width: 1024px) 40vw, 100vw"
          className="shadow-[0_40px_70px_-45px_rgb(40_21_9/0.55)]"
        />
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
              {...responsiveImage(eventImage(event), "(min-width: 1024px) 40vw, 1px")}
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
              className="group flex items-center gap-5 py-5 lg:py-8"
            >
              <Photo
                src={eventImage(event)}
                alt=""
                ratio="aspect-[4/3]"
                sizes="(min-width: 640px) 128px, 96px"
                className="w-24 shrink-0 sm:w-32 lg:hidden"
              />
              <span className="min-w-0 transition-transform duration-500 ease-out-quart lg:group-hover:translate-x-2 lg:group-focus-visible:translate-x-2">
                <span
                  className={cn(
                    "display block text-[clamp(1.5rem,3.1vw,2.6rem)] font-light tracking-[-0.01em] transition-colors duration-300",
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
      <div className="container-site py-24 lg:py-36">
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

/**
 * The restaurant's photograph: the one chosen for the Dining page. If the opening of this page
 * already shows that one, the table laid in the garden is shown instead, so nothing repeats.
 */
function useDiningPicture(): string | null {
  const { content, photo } = useSiteContent();
  const own = content.dining_intro.image_url;
  if (!own) return photo(null, stockImages.dining);
  return firstUnused([own, diningTableImage, stockImages.dining], [content.home_hero.image_url, content.home_intro.image_url]);
}

function Dining() {
  const { content, isPending } = useSiteContent();
  const picture = useDiningPicture();
  const menu = useMenu({ publicOnly: true });
  const featured = (menu.data ?? [])
    .flatMap((category) => category.products)
    .filter((product) => product.is_available)
    .slice(0, 4);
  const ownImage = content.dining_intro.image_url;
  const hasMenu = (menu.data ?? []).some((category) => category.products.length > 0);

  return (
    <section className="bg-espresso text-ivory">
      <div className="container-site grid items-center gap-14 py-24 lg:grid-cols-12 lg:gap-16 lg:py-40">
        <Reveal className="relative lg:col-span-6">
          <Photo src={picture} alt="" ratio="aspect-[4/3]" className="bg-walnut" />
          {ownImage || isPending ? null : (
            <Photo
              src={stockImages.diningPlate}
              alt=""
              ratio="aspect-[3/4]"
              sizes="(min-width: 1024px) 18vw, 36vw"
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
                <li key={product.id} className="flex items-baseline justify-between gap-6 border-b border-ivory/20 py-3.5">
                  <span className="font-serif text-xl font-light">{product.name}</span>
                  <span className="tnum shrink-0 text-[15px] text-gold-soft">{formatPeso(product.price)}</span>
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

/** How wide each of those frames is shown. */
const frameSizes = [
  "(min-width: 1024px) 58vw, 100vw",
  "(min-width: 1024px) 42vw, 50vw",
  "(min-width: 1024px) 33vw, 50vw",
  "(min-width: 1024px) 25vw, 100vw",
];

function Photographs() {
  const { content, photo, isPending: contentPending } = useSiteContent();
  const events = useSiteEventTypes();
  const diningPicture = useDiningPicture();
  const gallery = useGallery({ publishedOnly: true });
  const published = gallery.data ?? [];
  // While the gallery is on its way, assume it has photographs: the frames wait empty, so the
  // bundled set does not show first and then change.
  const fromGallery = gallery.isPending || published.length > 0;
  // Which four to show depends on what the rest of the page shows, so that is waited for too.
  const waiting = gallery.isPending || contentPending || events.isPending;

  // The photographs the sections above already show. The gallery's photographs that
  // are not among them come first here, so the page does not carry the same one twice.
  const shownElsewhere = [
    photo(content.home_hero.image_url, stockImages.hero),
    photo(content.home_intro.image_url, stockImages.intro),
    diningPicture,
    ...events.eventTypes.map(eventImage),
  ];
  const fresh = published.filter((image) => !shownElsewhere.includes(image.image_url));
  const repeated = published.filter((image) => shownElsewhere.includes(image.image_url));

  // The venue's own photographs once there are any; until then, the bundled set as atmosphere.
  const frames: Frame[] = waiting
    ? Array.from({ length: 4 }, () => ({ src: "", alt: "" }))
    : fromGallery
      ? [...fresh, ...repeated].slice(0, 4).map((image) => ({ src: image.image_url, alt: image.caption || "" }))
      : [stockImages.shore, stockImages.about, stockImages.bayMorning, stockImages.aboutSecondary].map((src) => ({
          src,
          alt: "",
        }));

  return (
    <section className="container-site py-24 lg:py-36">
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
            {frame.src ? (
              <img
                {...responsiveImage(frame.src, frameSizes[index])}
                alt={frame.alt}
                loading="lazy"
                decoding="async"
                className="size-full object-cover"
              />
            ) : null}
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
      <div className="container-site py-24 lg:py-36">
        <h2 className="sr-only">From our guests</h2>
        <Reveal>
          <figure>
            <blockquote className="display max-w-[26ch] text-[clamp(1.75rem,3.6vw,3rem)] font-light text-espresso">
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

export default function HomePage() {
  const { content } = useSiteContent();
  usePageMeta(pageHeads.home(content));
  return (
    <>
      <Hero />
      <Introduction />
      <Celebrations />
      <Dining />
      <Photographs />
      <GuestWords />
      <ReserveBand />
    </>
  );
}
