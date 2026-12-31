import { Link } from "react-router";
import { actions, useContactInfo } from "@/components/site/content";
import { ContentNotice, Reveal, SectionError, TextLink } from "@/components/site/parts";
import { Button } from "@/components/ui/button";
import { useBusinessSettings, useSiteContent } from "@/features/content/api";
import { usePageMeta } from "@/hooks/usePageMeta";
import { BRAND } from "@/lib/constants";
import { mapLinks } from "@/lib/maps";

/** The venue's Facebook page, where guests message the team. The link saved in Settings is used when there is one. */
const FACEBOOK_PAGE = "https://www.facebook.com/profile.php?id=61591684541021";

export default function ContactPage() {
  const { content } = useSiteContent();
  usePageMeta({ title: "Contact", description: content.contact_intro.body });
  const settingsQuery = useBusinessSettings();
  const contact = useContactInfo();
  const { settings } = settingsQuery;
  const map = mapLinks(contact.mapUrl, BRAND.name);
  const directionsUrl = map?.directionsUrl ?? contact.mapUrl;

  return (
    <>
      <ContentNotice />

      <div className="container-site flex flex-col items-center pb-20 pt-12 text-center sm:pt-16 lg:pb-28 lg:pt-20">
        <h1 className="display text-[clamp(2.2rem,4.6vw,3.75rem)] text-espresso">Find Your Way to Bayfront Oasis</h1>
        {contact.address ? (
          <p className="mt-5 max-w-[56ch] text-lg leading-relaxed text-muted">We are at {contact.address}.</p>
        ) : null}

        {map ? (
          <iframe
            src={map.embedUrl}
            title={`Map showing ${BRAND.name}`}
            loading="lazy"
            referrerPolicy="no-referrer-when-downgrade"
            allowFullScreen
            className="mt-10 block h-[22rem] w-full max-w-5xl rounded-2xl border border-line bg-beige shadow-card sm:h-[28rem] lg:h-[32rem]"
          />
        ) : null}
        <div className="mt-8 flex w-full flex-col justify-center gap-3 sm:w-auto sm:flex-row">
          {directionsUrl ? (
            <Button asChild variant="gold" size="lg">
              <a href={directionsUrl} target="_blank" rel="noopener noreferrer">
                Get Directions on Google Maps
              </a>
            </Button>
          ) : null}
          <Button asChild variant="outline" size="lg">
            <a href={contact.facebookUrl ?? FACEBOOK_PAGE} target="_blank" rel="noopener noreferrer">
              Contact Us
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

      <section className="bg-sand" aria-labelledby="contact-reserve-heading">
        <div className="container-site grid items-center gap-10 py-16 lg:grid-cols-12 lg:gap-16 lg:py-24">
          <Reveal className="lg:col-span-6">
            <h2 id="contact-reserve-heading" className="display text-[clamp(1.9rem,3.8vw,3.1rem)] text-espresso">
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
                <Button asChild size="lg">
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
