import { Link } from "react-router";
import { useContactInfo } from "@/components/site/content";
import { ContactDetails, ContentNotice, PageIntro, Photo, Reveal, SectionError, TextLink } from "@/components/site/parts";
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

  return (
    <>
      <ContentNotice />
      <PageIntro
        heading={content.contact_intro.heading}
        body={
          contact.hasAny
            ? content.contact_intro.body
            : "Our address, contact numbers and opening hours will be listed on this page. Until then, the quickest way to reach us is a reservation request."
        }
      />

      <div className="container-site grid gap-14 pb-20 lg:grid-cols-12 lg:gap-16 lg:pb-28">
        <section className="lg:col-span-5" aria-labelledby="contact-details-heading">
          <h2 id="contact-details-heading" className="display text-[clamp(1.7rem,3vw,2.4rem)] text-espresso">
            Find and reach us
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
          {map ? (
            <div className="mt-9">
              <iframe
                src={map.embedUrl}
                title={`Map showing ${BRAND.name}`}
                loading="lazy"
                referrerPolicy="no-referrer-when-downgrade"
                allowFullScreen
                className="block h-[22rem] w-full rounded-lg border border-line bg-beige shadow-card sm:h-[26rem]"
              />
              <Button asChild size="lg" className="mt-5 w-full sm:w-auto">
                <a href={map.directionsUrl} target="_blank" rel="noopener noreferrer">
                  Get directions on Google Maps
                </a>
              </Button>
            </div>
          ) : null}
        </section>

        <section className="lg:col-span-6 lg:col-start-7" aria-labelledby="contact-reserve-heading">
          <Reveal>
            <Photo src={stockImages.shore} alt="" ratio="aspect-[3/2]" priority />
          </Reveal>
          <h2 id="contact-reserve-heading" className="display mt-10 text-[clamp(1.7rem,3vw,2.4rem)] text-espresso">
            Reservations and event inquiries
          </h2>
          {settings.reservations_enabled ? (
            <p className="mt-4 max-w-[52ch] text-base leading-relaxed text-muted">
              Send a request for a table or an event online. You receive a reference straight away, and the request stays
              pending until our team confirms it.
            </p>
          ) : (
            <p className="mt-4 max-w-[52ch] text-base leading-relaxed text-muted">
              {settings.reservation_notice?.trim() ||
                "Online reservations are not being accepted at the moment. Please contact us directly."}
            </p>
          )}
          <div className="mt-7 flex flex-wrap items-center gap-x-7 gap-y-4">
            {settings.reservations_enabled ? (
              <>
                <Button asChild size="lg">
                  <Link to="/reserve?type=dining">Reserve a table</Link>
                </Button>
                <Button asChild variant="outline" size="lg">
                  <Link to="/reserve?type=event">Inquire about an event</Link>
                </Button>
              </>
            ) : null}
            <TextLink to="/reservation">Check a reservation</TextLink>
          </div>
        </section>
      </div>
    </>
  );
}
