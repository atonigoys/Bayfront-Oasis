import * as React from "react";
import { Link } from "react-router";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/display";
import { useBusinessSettings, useSiteContent } from "@/features/content/api";
import { BRAND } from "@/lib/constants";
import { getErrorMessage } from "@/lib/errors";
import { responsiveImage, tallImage } from "@/lib/responsive";
import { leadLayouts } from "@/lib/seo";
import { servedLeadImage } from "@/lib/served";
import { cn } from "@/lib/utils";
import { actions, type ContactInfo, useContactInfo } from "./content";

/**
 * The mark in the navigation: a logo uploaded in Settings when there is one, otherwise the round
 * sunset mark from the badge. The link around it carries the name for screen readers.
 */
export function Wordmark({ className, imageClassName }: { className?: string; imageClassName?: string }) {
  const { settings } = useBusinessSettings();
  const name = settings.business_name?.trim() || BRAND.name;
  if (settings.logo_url) {
    return <img src={settings.logo_url} alt={name} className={cn("h-9 w-auto max-w-[11rem] object-contain", imageClassName)} />;
  }
  return (
    <span className={cn("flex items-center", className)}>
      <img {...responsiveImage(BRAND.emblem, "48px")} alt={name} width={48} height={48} className={cn("size-11 shrink-0 lg:size-12", imageClassName)} />
    </span>
  );
}

/**
 * The full badge logo (a logo uploaded in Settings takes its place). Its lettering is dark brown, so on
 * dark surfaces it sits on an ivory panel.
 */
export function FullLogo({
  className,
  imageClassName,
  plate = false,
  sizes = "116px",
}: {
  className?: string;
  imageClassName?: string;
  plate?: boolean;
  /** How wide the logo is shown, so a copy of the right size is fetched. */
  sizes?: string;
}) {
  const { settings } = useBusinessSettings();
  const alt = settings.legal_name?.trim() || settings.business_name?.trim() || BRAND.legalName;
  const image = settings.logo_url ? (
    <img src={settings.logo_url} alt={alt} className={cn("h-28 w-auto object-contain", imageClassName)} />
  ) : (
    <img {...responsiveImage(BRAND.logo, sizes)} alt={alt} loading="lazy" decoding="async" className={cn("h-28 w-auto object-contain", imageClassName)} />
  );
  if (!plate) return <span className={cn("inline-flex", className)}>{image}</span>;
  return <span className={cn("inline-flex rounded-md bg-ivory p-3", className)}>{image}</span>;
}

/** Fades content up once as it enters the viewport. Skipped under "reduce motion". */
export function Reveal({
  children,
  className,
  delay = 0,
}: {
  children: React.ReactNode;
  className?: string;
  /** Milliseconds to wait, for a gentle sequence within one group. */
  delay?: number;
}) {
  const ref = React.useRef<HTMLDivElement>(null);
  const [shown, setShown] = React.useState(false);

  React.useEffect(() => {
    const element = ref.current;
    if (!element || shown) return;
    if (typeof IntersectionObserver === "undefined") {
      setShown(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setShown(true);
          observer.disconnect();
        }
      },
      { rootMargin: "0px 0px -6% 0px" },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [shown]);

  return (
    <div
      ref={ref}
      className={cn(shown ? "animate-reveal" : "opacity-0", className)}
      style={delay && shown ? { animationDelay: `${delay}ms` } : undefined}
    >
      {children}
    </div>
  );
}

interface PhotoProps {
  /** Leave empty while the photograph is not known yet; the box holds its place. */
  src: string | null | undefined;
  alt: string;
  /** Tailwind aspect-ratio class. The box is reserved before the image loads. */
  ratio?: string;
  className?: string;
  imageClassName?: string;
  /** Load at once with high priority (the first image on a page). */
  priority?: boolean;
  /** How wide the photograph is shown, so the browser fetches a copy of the right size. */
  sizes?: string;
}

/** A photograph in a box of fixed proportions, so the page does not jump as images arrive. */
export function Photo({
  src,
  alt,
  ratio = "aspect-[3/2]",
  className,
  imageClassName,
  priority,
  sizes = "(min-width: 1024px) 50vw, 100vw",
}: PhotoProps) {
  return (
    <div className={cn("overflow-hidden bg-beige", ratio, className)}>
      {src ? (
        <img
          {...responsiveImage(src, sizes)}
          alt={alt}
          loading={priority ? "eager" : "lazy"}
          fetchPriority={priority ? "high" : undefined}
          decoding="async"
          className={cn("size-full object-cover", imageClassName)}
        />
      ) : null}
    </div>
  );
}

/** The opening of an inner page: a large serif heading with one short paragraph. */
export function PageIntro({
  heading,
  body,
  children,
  className,
}: {
  heading: string;
  body?: string | null;
  children?: React.ReactNode;
  className?: string;
}) {
  return (
    <header className={cn("container-site pb-10 pt-12 sm:pt-16 lg:pb-14 lg:pt-24", className)}>
      <h1 className="display max-w-[18ch] text-[clamp(2.6rem,6.4vw,5.25rem)] text-espresso">{heading}</h1>
      {body ? <p className="mt-6 max-w-[60ch] text-lg leading-relaxed text-muted">{body}</p> : null}
      {children}
    </header>
  );
}

/**
 * A heading with its chosen words in gold. Words wrapped in asterisks in the saved text
 * (for example: Savor the Moment. *Stay for the View.*) are the emphasis. On light
 * surfaces the deeper gold is used so the words stay readable.
 */
export function accent(text: string | null | undefined, tone: "light" | "dark" = "light"): React.ReactNode {
  const parts = (text ?? "").split(/\*([^*]+)\*/g);
  if (parts.length === 1) return parts[0];
  return parts.map((part, index) =>
    index % 2 === 1 ? (
      <em key={index} className={cn("inline-block not-italic", tone === "dark" ? "text-gold" : "text-gold-deep")}>
        {part}
      </em>
    ) : (
      part
    ),
  );
}

/** Darkens a page photograph behind the navigation and behind the heading at its foot. */
const pageHeroScrim = [
  // An even tint first, so the lettering reads on any photograph, however bright or busy.
  "linear-gradient(rgb(20 10 4 / 0.28), rgb(20 10 4 / 0.28))",
  // Deeper on the side the heading is set on; the far side keeps more of the picture.
  "linear-gradient(90deg, rgb(20 10 4 / 0.68) 0%, rgb(20 10 4 / 0.36) 48%, rgb(20 10 4 / 0) 100%)",
  "linear-gradient(180deg, rgb(20 10 4 / 0.6) 0%, rgb(20 10 4 / 0.08) 24%, rgb(20 10 4 / 0.16) 50%, rgb(20 10 4 / 0.82) 100%)",
].join(", ");

/**
 * The opening of a main page: one photograph edge to edge with the heading set on it.
 * The navigation sits on top of it (see `opensWithHero` in SiteLayout), so a page that
 * uses this must be listed there.
 */
/**
 * A photograph that fills the opening of a page. On a screen matching `tallMedia` (a phone held
 * upright) an upright crop of the same photograph is used where one exists, so the parts that
 * would be cut off at the sides are never downloaded. Only the first photograph on a page is
 * `priority`; the rest wait their turn.
 */
export function HeroPhoto({
  src,
  className,
  priority = false,
  tallMedia,
  tallSizes,
  wideSizes,
}: {
  src: string;
  className?: string;
  priority?: boolean;
  tallMedia: string;
  tallSizes: string;
  wideSizes: string;
}) {
  const tall = tallImage(src);
  return (
    <picture className="contents">
      {tall ? <source media={tallMedia} srcSet={tall.srcSet} sizes={tallSizes} width={tall.width} height={tall.height} /> : null}
      <img
        {...responsiveImage(src, wideSizes)}
        alt=""
        fetchPriority={priority ? "high" : "low"}
        decoding="async"
        className={className}
      />
    </picture>
  );
}

/** How long each photograph of a hero slideshow stays, in milliseconds. */
const HERO_SLIDE_MS = 3000;
/** Where each slideshow had got to, so it carries on from there when the visitor comes back to the page. */
const heroSlidePosition = new Map<string, number>();

export function PageHero({
  heading,
  body,
  image,
  slides,
  children,
}: {
  heading: string;
  body?: string | null;
  /** Leave empty while the photograph is not known yet; the dark ground holds its place. */
  image?: string | null;
  /** More photographs to fade through after the first, one every few seconds. */
  slides?: string[];
  children?: React.ReactNode;
}) {
  // Until the photograph is known, the one the served page named is shown, so a visitor
  // arriving on this page sees it straight away.
  const photos = [...new Set([image ?? servedLeadImage(), ...(slides ?? [])].filter((src): src is string => Boolean(src)))];
  const [step, setStep] = React.useState(() => heroSlidePosition.get(heading) ?? 0);
  React.useEffect(() => {
    heroSlidePosition.set(heading, step);
  }, [heading, step]);
  const current = photos.length ? step % photos.length : 0;
  // Each photograph is fetched only shortly before its turn: the first alone at the start, so
  // nothing competes with it, and the next one part of the way through each pause.
  const [ahead, setAhead] = React.useState(false);
  const reached = Math.min(step + (ahead ? 1 : 0), photos.length - 1);
  const moving = photos.length > 1;
  React.useEffect(() => {
    setAhead(false);
    if (!moving || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setTimeout(() => setAhead(true), HERO_SLIDE_MS / 2);
    return () => window.clearTimeout(timer);
  }, [step, moving]);

  React.useEffect(() => {
    if (photos.length < 2) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setInterval(() => {
      if (!document.hidden) setStep((value) => value + 1);
    }, HERO_SLIDE_MS);
    return () => window.clearInterval(timer);
  }, [photos.length]);

  return (
    <header className="relative isolate -mt-[var(--header-h)] flex min-h-[30rem] flex-col justify-end overflow-hidden bg-espresso text-ivory sm:min-h-[68svh] lg:min-h-[76svh]">
      {photos.slice(0, reached + 1).map((src, index) => (
        <HeroPhoto
          key={src}
          src={src}
          priority={index === 0}
          {...leadLayouts.banner}
          className={cn(
            "absolute inset-0 -z-20 size-full object-cover transition-opacity duration-1000 ease-out",
            // No fade for the photograph the served page named: it is ready and shown at once.
            index === 0 && step === 0 && src !== servedLeadImage() && "animate-fade-in",
            index === current ? "opacity-100" : "opacity-0",
          )}
        />
      ))}
      <div className="absolute inset-0 -z-10" style={{ backgroundImage: pageHeroScrim }} aria-hidden />
      <div className="container-site animate-reveal pb-10 pt-[calc(var(--header-h)+4rem)] sm:pb-14 lg:pb-20">
        <h1 className="display max-w-[17ch] text-[clamp(2.6rem,6.4vw,5.5rem)] font-light tracking-[-0.015em] drop-shadow-[0_2px_14px_rgb(20_10_4/0.4)]">
          {accent(heading, "dark")}
        </h1>
        {body ? <p className="mt-5 max-w-[58ch] text-lg leading-relaxed text-ivory/90 lg:mt-7 lg:text-xl">{body}</p> : null}
        {children}
      </div>
    </header>
  );
}

/** Text-styled link with an underline that draws in on hover. For use on light surfaces. */
export function TextLink({
  to,
  children,
  className,
}: {
  to: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <Link to={to} className={cn("link-quiet pb-0.5 text-[15px] font-medium text-gold-deep", className)}>
      {children}
    </Link>
  );
}

/** The closing invitation on most pages: one line and the way to reserve, on a plain brown band. */
export function ReserveBand({
  heading = "Your table, or your celebration, by the bay.",
  body = "Choose your date and tell us how many are coming. It takes a few short steps.",
  actionLabel = actions.table.label,
  to = actions.table.to,
  image = null,
}: {
  heading?: string;
  body?: string;
  actionLabel?: string;
  to?: string;
  /** A photograph to set beside the words. The band is plain without one, which is how every page uses it. */
  image?: string | null;
}) {
  return (
    <section className="relative isolate overflow-hidden bg-espresso">
      {/* The photograph keeps to its own side, so the words never sit on top of it: above the
          words on phones and tablets, on the right on wider screens. The brown of the section
          is laid over its near edge in many small steps, so the two meet without a line. */}
      {image ? (
        <div className="relative aspect-[4/3] w-full sm:aspect-[16/9] lg:absolute lg:inset-y-0 lg:right-0 lg:-z-10 lg:aspect-auto lg:w-[66%]">
          <img
            {...responsiveImage(image, "(min-width: 1024px) 66vw, 100vw")}
            alt=""
            loading="lazy"
            decoding="async"
            className="absolute inset-0 size-full object-cover lg:object-left"
          />
          <div className="absolute inset-0 bg-espresso-deep/25" aria-hidden />
          <div className="reserve-band-fade absolute inset-0" aria-hidden />
        </div>
      ) : null}
      <div className={cn("container-site py-14 sm:py-20", image ? "lg:py-36" : "lg:py-24")}>
        <Reveal className={image ? "lg:max-w-[44%]" : undefined}>
          <h2 className="display max-w-[16ch] text-[clamp(2.2rem,5.4vw,4.5rem)] font-light tracking-[-0.015em] text-ivory">{heading}</h2>
          <p className="mt-5 max-w-[46ch] text-lg leading-relaxed text-ivory/85">{body}</p>
          <div className="mt-9 flex flex-wrap items-center gap-x-7 gap-y-4">
            <Button asChild variant="gold" size="xl">
              <Link to={to}>{actionLabel}</Link>
            </Button>
            <Link to={actions.status.to} className="link-quiet pb-0.5 text-[15px] font-medium text-ivory">
              {actions.status.label}
            </Link>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

/** Loading placeholder sized for a section of a public page. */
export function SectionLoading({ label = "Loading", className }: { label?: string; className?: string }) {
  return (
    <div className={cn("grid min-h-56 place-items-center", className)}>
      <span className="flex items-center gap-3 text-[15px] text-muted">
        <Spinner label={label} />
        <span aria-hidden>{label}…</span>
      </span>
    </div>
  );
}

/** A failed request, said plainly, with a way to try again. */
export function SectionError({
  error,
  onRetry,
  title = "This part of the page could not be loaded",
  className,
}: {
  error: unknown;
  onRetry?: () => void;
  title?: string;
  className?: string;
}) {
  return (
    <div role="alert" className={cn("max-w-xl border-l-2 border-danger/60 py-1 pl-5", className)}>
      <p className="font-serif text-xl text-espresso">{title}</p>
      <p className="mt-1.5 text-[15px] leading-relaxed text-muted">{getErrorMessage(error)}</p>
      {onRetry ? (
        <Button variant="outline" size="sm" className="mt-4" onClick={onRetry}>
          Try again
        </Button>
      ) : null}
    </div>
  );
}

/**
 * Page text is editable in the dashboard. If the latest version cannot be
 * fetched the page falls back to its standard wording; this says so.
 */
export function ContentNotice() {
  const { isError, refetch, isFetching } = useSiteContent();
  if (!isError) return null;
  return (
    <div role="status" className="border-b border-line bg-sand">
      <div className="container-site flex flex-wrap items-center gap-x-4 gap-y-1 py-2.5 text-[13px] text-muted">
        <p>The latest page content could not be loaded, so standard text is shown.</p>
        <button
          type="button"
          className="font-medium text-gold-deep underline-offset-4 hover:underline disabled:opacity-60"
          onClick={() => void refetch()}
          disabled={isFetching}
        >
          {isFetching ? "Trying again…" : "Try again"}
        </button>
      </div>
    </div>
  );
}

/** Splits text written with blank lines between paragraphs. */
export function paragraphs(text: string | null | undefined): string[] {
  return (text ?? "")
    .split(/\n\s*\n/)
    .map((part) => part.trim())
    .filter(Boolean);
}

/** An honest "nothing here yet", with somewhere to go next. */
export function QuietNote({
  title,
  children,
  action,
  className,
}: {
  title: string;
  children?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("max-w-xl", className)}>
      <p className="font-serif text-2xl leading-snug text-espresso">{title}</p>
      {children ? <p className="mt-2.5 text-[15px] leading-relaxed text-muted">{children}</p> : null}
      {action ? <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-3">{action}</div> : null}
    </div>
  );
}

const lightLink = "link-quiet pb-0.5 text-charcoal";
const darkLink = "link-quiet pb-0.5 text-ivory";

/**
 * The venue's contact details as a definition list. Only the details that have
 * been entered are shown; when none have, nothing is rendered.
 */
export function ContactDetails({
  info,
  tone = "light",
  showHours = true,
  showMapLink = true,
  className,
}: {
  info?: ContactInfo;
  tone?: "light" | "dark";
  showHours?: boolean;
  /** Turn off where a "Get Directions" button already sits beside these details. */
  showMapLink?: boolean;
  className?: string;
}) {
  const fromSettings = useContactInfo();
  const stored = info ?? fromSettings;
  const contact = showMapLink ? stored : { ...stored, mapUrl: null };
  if (!stored.hasAny) return null;

  const link = tone === "dark" ? darkLink : lightLink;
  const term = cn("text-[13px]", tone === "dark" ? "text-ivory/60" : "text-muted");
  const detail = cn("mt-1 text-[15px] leading-relaxed", tone === "dark" ? "text-ivory" : "text-charcoal");

  return (
    <dl className={cn("space-y-5", className)}>
      {contact.address ? (
        <div>
          <dt className={term}>Address</dt>
          <dd className={cn(detail, "whitespace-pre-line")}>
            {contact.address}
            {contact.mapUrl ? (
              <>
                <br />
                <a href={contact.mapUrl} target="_blank" rel="noopener noreferrer" className={cn(link, "font-medium")}>
                  Open in maps
                </a>
              </>
            ) : null}
          </dd>
        </div>
      ) : contact.mapUrl ? (
        <div>
          <dt className={term}>Location</dt>
          <dd className={detail}>
            <a href={contact.mapUrl} target="_blank" rel="noopener noreferrer" className={cn(link, "font-medium")}>
              Open in maps
            </a>
          </dd>
        </div>
      ) : null}
      {contact.phone ? (
        <div>
          <dt className={term}>Phone</dt>
          <dd className={detail}>
            {contact.phoneHref ? (
              <a href={contact.phoneHref} className={link}>
                {contact.phone}
              </a>
            ) : (
              contact.phone
            )}
          </dd>
        </div>
      ) : null}
      {contact.email ? (
        <div>
          <dt className={term}>Email</dt>
          <dd className={detail}>
            <a href={`mailto:${contact.email}`} className={cn(link, "break-all")}>
              {contact.email}
            </a>
          </dd>
        </div>
      ) : null}
      {showHours && contact.hours.length > 0 ? (
        <div>
          <dt className={term}>Opening hours</dt>
          <dd className={detail}>
            <ul className="space-y-1">
              {contact.hours.map((row, index) => (
                <li key={`${row.label}-${index}`} className="flex flex-wrap justify-between gap-x-6">
                  <span>{row.label}</span>
                  <span className={tone === "dark" ? "text-ivory/80" : "text-muted"}>{row.hours}</span>
                </li>
              ))}
            </ul>
          </dd>
        </div>
      ) : null}
      {contact.facebookUrl || contact.instagramUrl ? (
        <div>
          <dt className={term}>Follow</dt>
          <dd className={cn(detail, "flex flex-wrap gap-x-6 gap-y-1")}>
            {contact.facebookUrl ? (
              <a href={contact.facebookUrl} target="_blank" rel="noopener noreferrer" className={link}>
                Facebook
              </a>
            ) : null}
            {contact.instagramUrl ? (
              <a href={contact.instagramUrl} target="_blank" rel="noopener noreferrer" className={link}>
                Instagram
              </a>
            ) : null}
          </dd>
        </div>
      ) : null}
    </dl>
  );
}
