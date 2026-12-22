import * as React from "react";
import { Link } from "react-router";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/display";
import { useBusinessSettings, useSiteContent } from "@/features/content/api";
import { BRAND, stockImages } from "@/lib/constants";
import { getErrorMessage } from "@/lib/errors";
import { cn } from "@/lib/utils";
import { type ContactInfo, useContactInfo } from "./content";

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
      <img src={BRAND.emblem} alt={name} width={48} height={48} className={cn("size-11 shrink-0 lg:size-12", imageClassName)} />
    </span>
  );
}

/**
 * The full badge logo (a logo uploaded in Settings takes its place). Its lettering is dark brown, so on
 * dark surfaces it sits on an ivory panel.
 */
export function FullLogo({ className, imageClassName, plate = false }: { className?: string; imageClassName?: string; plate?: boolean }) {
  const { settings } = useBusinessSettings();
  const alt = settings.legal_name?.trim() || settings.business_name?.trim() || BRAND.legalName;
  const image = <img src={settings.logo_url || BRAND.logo} alt={alt} className={cn("h-28 w-auto object-contain", imageClassName)} />;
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
  src: string;
  alt: string;
  /** Tailwind aspect-ratio class. The box is reserved before the image loads. */
  ratio?: string;
  className?: string;
  imageClassName?: string;
  /** Load at once with high priority (the first image on a page). */
  priority?: boolean;
}

/** A photograph in a box of fixed proportions, so the page does not jump as images arrive. */
export function Photo({ src, alt, ratio = "aspect-[3/2]", className, imageClassName, priority }: PhotoProps) {
  return (
    <div className={cn("overflow-hidden bg-beige", ratio, className)}>
      <img
        src={src}
        alt={alt}
        loading={priority ? "eager" : "lazy"}
        fetchPriority={priority ? "high" : undefined}
        decoding="async"
        className={cn("size-full object-cover", imageClassName)}
      />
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

/** The closing invitation on most pages: a photograph, one line and the way to reserve. */
export function ReserveBand({
  heading = "Your table, or your celebration, by the bay.",
  body = "Send a reservation request online. It stays pending until our team confirms it.",
  actionLabel = "Reserve Your Experience",
  to = "/reserve",
  image = stockImages.bayBeach,
}: {
  heading?: string;
  body?: string;
  actionLabel?: string;
  to?: string;
  image?: string;
}) {
  return (
    <section className="relative isolate overflow-hidden bg-espresso">
      <img src={image} alt="" loading="lazy" decoding="async" className="absolute inset-0 -z-10 size-full object-cover" />
      <div className="absolute inset-0 -z-10 bg-espresso-deep/70" aria-hidden />
      <div className="container-site py-20 sm:py-28 lg:py-36">
        <Reveal>
          <h2 className="display max-w-[16ch] text-[clamp(2.2rem,5.4vw,4.5rem)] text-ivory">{heading}</h2>
          <p className="mt-5 max-w-[46ch] text-lg leading-relaxed text-ivory/85">{body}</p>
          <div className="mt-9 flex flex-wrap items-center gap-x-7 gap-y-4">
            <Button asChild variant="gold" size="xl">
              <Link to={to}>{actionLabel}</Link>
            </Button>
            <Link to="/reservation" className="link-quiet pb-0.5 text-[15px] font-medium text-ivory">
              Check a reservation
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
  className,
}: {
  info?: ContactInfo;
  tone?: "light" | "dark";
  showHours?: boolean;
  className?: string;
}) {
  const fromSettings = useContactInfo();
  const contact = info ?? fromSettings;
  if (!contact.hasAny) return null;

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
