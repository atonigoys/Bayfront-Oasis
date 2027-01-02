import { Link } from "react-router";
import { actions, useContactInfo } from "@/components/site/content";
import { ContactDetails, ContentNotice, Reveal, SectionError, TextLink } from "@/components/site/parts";
import { Button } from "@/components/ui/button";
import { useBusinessSettings, useSiteContent } from "@/features/content/api";
import { usePageMeta } from "@/hooks/usePageMeta";
import { pageHeads } from "@/lib/seo";
import { BRAND, FACEBOOK_PAGE } from "@/lib/constants";
import { mapLinks } from "@/lib/maps";
import { cn } from "@/lib/utils";

export default function ContactPage() {
  const { content } = useSiteContent();
  usePageMeta(pageHeads.contact(content));
  const settingsQuery = useBusinessSettings();
  const contact = useContactInfo();
  const { settings } = settingsQuery;
  const map = mapLinks(contact.mapUrl, BRAND.name);
  const directionsUrl = map?.directionsUrl ?? contact.mapUrl;
  // Until the venue details arrive, the map keeps its place so nothing jumps when they do.
  const loading = settingsQuery.isPending;
  const hasMoreDetails = Boolean(
    contact.phone || contact.email || contact.hours.length || contact.facebookUrl || contact.instagramUrl,
  );

  return (
    <>
      <ContentNotice />

      <div className="container-site grid gap-12 pb-24 pt-12 sm:pt-16 lg:grid-cols-12 lg:items-stretch lg:gap-16 lg:pb-36 lg:pt-24">
        <div className={map || loading ? "lg:col-span-5" : "lg:col-span-8"}>
          <h1 className="display max-w-[14ch] text-[clamp(2.6rem,5.4vw,4.5rem)] font-light tracking-[-0.015em] text-espresso">
            Find Your Way to Bayfront Oasis
          </h1>
          {contact.address ? (
            <p className="mt-7 max-w-[40ch] whitespace-pre-line text-lg leading-[1.75] text-muted lg:text-[1.1875rem]">
              We are at {contact.address}.
            </p>
          ) : null}

          {/* Phone, email, opening hours and social pages: whichever have been entered in Settings. */}
          {hasMoreDetails ? (
            <ContactDetails
              info={{ ...contact, address: null, mapUrl: null }}
              className="mt-10 max-w-md border-t border-line-strong pt-8"
            />
          ) : null}

          {/* The buttons wait for the details, so the page does not rearrange itself as they arrive. */}
          <div
            className={cn(
              "mt-10 flex w-full flex-col gap-3 sm:w-auto sm:flex-row lg:flex-col xl:flex-row",
              loading && "invisible",
            )}
          >
            {directionsUrl ? (
              <Button asChild variant="gold" size="lg">
                <a href={directionsUrl} target="_blank" rel="noopener noreferrer">
                  Get Directions on Google Maps
                </a>
              </Button>
            ) : null}
            <Button asChild variant="outline" size="lg">
              <a href={contact.facebookUrl ?? FACEBOOK_PAGE} target="_blank" rel="noopener noreferrer">
                Message Us on Facebook
              </a>
            </Button>
          </div>

          {settingsQuery.isError ? (
            <SectionError
              className="mt-12"
              error={settingsQuery.error}
              onRetry={() => void settingsQuery.refetch()}
              title="Our contact details could not be loaded"
            />
          ) : !contact.hasAny && !settingsQuery.isPending ? (
            <p className="mt-10 text-base leading-relaxed text-muted">Contact details have not been published yet.</p>
          ) : null}
        </div>

        {loading ? (
          <div
            className="h-[22rem] rounded-md border border-line bg-beige sm:h-[28rem] lg:col-span-7 lg:h-auto lg:min-h-[34rem]"
            aria-hidden
          />
        ) : map ? (
          <div className="lg:col-span-7">
            <iframe
              src={map.embedUrl}
              title={`Map showing ${BRAND.name}`}
              loading="lazy"
              referrerPolicy="no-referrer-when-downgrade"
              allowFullScreen
              className="block h-[22rem] w-full rounded-md border border-line bg-beige shadow-[0_40px_70px_-45px_rgb(40_21_9/0.55)] sm:h-[28rem] lg:h-full lg:min-h-[34rem]"
            />
          </div>
        ) : null}
      </div>
      <section className="bg-sand" aria-labelledby="contact-reserve-heading">
        <div className="container-site grid items-center gap-10 py-20 lg:grid-cols-12 lg:gap-16 lg:py-32">
          <Reveal className="lg:col-span-6">
            <h2 id="contact-reserve-heading" className="display text-[clamp(2.1rem,4.6vw,3.9rem)] font-light tracking-[-0.015em] text-espresso">
              A table, or a day to plan
            </h2>
            {settings.reservations_enabled ? (
              <p className="mt-5 max-w-[52ch] text-lg leading-relaxed text-muted">
                Send your request online for a table or an event. You get a reference number straight away, and can
                use it to follow your request.
              </p>
            ) : (
              <p className="mt-5 max-w-[52ch] text-lg leading-relaxed text-muted">
                {settings.reservation_notice?.trim() ||
                  "Online reservations are not being accepted at the moment. Please contact us directly."}
              </p>
            )}
          </Reveal>
          <Reveal className="flex flex-wrap items-center gap-x-5 gap-y-4 lg:col-span-5 lg:col-start-8 lg:justify-end" delay={100}>
            {settings.reservations_enabled ? (
              <>
                <Button asChild variant="gold" size="lg">
                  <Link to={actions.table.to}>{actions.table.label}</Link>
                </Button>
                <Button asChild variant="outline" size="lg">
                  <Link to={actions.event.to}>{actions.event.label}</Link>
                </Button>
              </>
            ) : null}
            <TextLink to={actions.status.to}>{actions.status.label}</TextLink>
          </Reveal>
        </div>
      </section>
    </>
  );
}
