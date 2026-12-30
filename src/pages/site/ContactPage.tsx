import { Link } from "react-router";
import { useContactInfo } from "@/components/site/content";
import { accent, ContactDetails, ContentNotice, Photo, Reveal, SectionError, TextLink } from "@/components/site/parts";
import { Button } from "@/components/ui/button";
import { useBusinessSettings, useSiteContent } from "@/features/content/api";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { BRAND, stockImages } from "@/lib/constants";
import { mapLinks } from "@/lib/maps";

export default function ContactPage() {
  useDocumentTitle("Contact");
  const { content } = useSiteContent();
  const settingsQuery = useBusinessSettings();
  const contact = useContactInfo();
  const { settings } = settingsQuery;
  const map = mapLinks(contact.mapUrl, BRAND.name);
  const directionsUrl = map?.directionsUrl ?? contact.mapUrl;

  return (
    <>
      <ContentNotice />

      <div className="container-site grid gap-12 pb-20 pt-12 sm:pt-16 lg:grid-cols-12 lg:gap-16 lg:pb-28 lg:pt-24">
        {/* Left: the welcome and the quickest ways to act. */}
        <header className="lg:col-span-5">
          <div className="lg:sticky lg:top-[calc(var(--header-h)+3rem)]">
            <h1 className="display max-w-[12ch] text-[clamp(2.6rem,5.6vw,4.75rem)] text-espresso">
              {accent(content.contact_intro.heading)}
            </h1>
            <p className="mt-7 max-w-[46ch] text-lg leading-relaxed text-muted">
              {contact.hasAny
                ? content.contact_intro.body
                : "Our address, contact numbers and opening hours will be listed on this page. Until then, the quickest way to reach us is a reservation request."}
            </p>
            <div className="mt-9 flex flex-wrap items-center gap-x-4 gap-y-3">
              {directionsUrl ? (
                <Button asChild size="lg">
                  <a href={directionsUrl} target="_blank" rel="noopener noreferrer">
                    Get Directions
                  </a>
                </Button>
              ) : null}
              {contact.phoneHref ? (
                <Button asChild variant="outline" size="lg">
                  <a href={contact.phoneHref}>Call {contact.phone}</a>
                </Button>
              ) : null}
              {!directionsUrl && !contact.phoneHref && settings.reservations_enabled ? (
                <Button asChild size="lg">
                  <Link to="/reserve">Reserve Your Experience</Link>
                </Button>
              ) : null}
            </div>
          </div>
        </header>

        {/* Right: the details themselves, and the map. */}
        <section className="lg:col-span-6 lg:col-start-7" aria-labelledby="contact-details-heading">
          <div className="border border-line bg-white px-6 py-7 shadow-card sm:px-9 sm:py-9">
            <h2 id="contact-details-heading" className="display text-[clamp(1.7rem,3vw,2.4rem)] text-espresso">
              Where to find us
            </h2>
            {settingsQuery.isError ? (
              <SectionError
                className="mt-6"
                error={settingsQuery.error}
                onRetry={() => void settingsQuery.refetch()}
                title="Our contact details could not be loaded"
              />
            ) : contact.hasAny ? (
              <ContactDetails info={contact} className="mt-7 [&_dd]:text-lg" />
            ) : settingsQuery.isPending ? (
              <p className="mt-6 text-[15px] text-muted">Loading contact details…</p>
            ) : (
              <p className="mt-6 max-w-[40ch] text-base leading-relaxed text-muted">
                Contact details have not been published yet.
              </p>
            )}
          </div>

          {map ? (
            <iframe
              src={map.embedUrl}
              title={`Map showing ${BRAND.name}`}
              loading="lazy"
              referrerPolicy="no-referrer-when-downgrade"
              allowFullScreen
              className="mt-6 block h-[22rem] w-full border border-line bg-beige shadow-card sm:h-[26rem]"
            />
          ) : (
            <Reveal className="mt-6">
              <Photo src={stockImages.shore} alt="" ratio="aspect-[3/2]" priority />
            </Reveal>
          )}
        </section>
      </div>

      <section className="bg-sand" aria-labelledby="contact-reserve-heading">
        <div className="container-site grid items-center gap-10 py-16 lg:grid-cols-12 lg:gap-16 lg:py-24">
          <Reveal className="lg:col-span-6">
            <h2 id="contact-reserve-heading" className="display text-[clamp(1.9rem,3.8vw,3.1rem)] text-espresso">
              A table, or a day to plan
            </h2>
            {settings.reservations_enabled ? (
              <p className="mt-5 max-w-[52ch] text-lg leading-relaxed text-muted">
                Send your request online for a table or an event. You get a reference number straight away, and the
                request stays pending until our team confirms it.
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
                  <Link to="/reserve?type=dining">Reserve a Table</Link>
                </Button>
                <Button asChild variant="outline" size="lg">
                  <Link to="/reserve?type=event">Plan an Event</Link>
                </Button>
              </>
            ) : null}
            <TextLink to="/reservation">Check a reservation</TextLink>
          </Reveal>
        </div>
      </section>
    </>
  );
}
