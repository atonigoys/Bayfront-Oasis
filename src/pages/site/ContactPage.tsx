import { Clock, type LucideIcon, Mail, Phone, Share2 } from "lucide-react";
import * as React from "react";
import { Link } from "react-router";
import { actions, type ContactInfo, useContactInfo } from "@/components/site/content";
import { ContentNotice, Reveal, SectionError, TextLink } from "@/components/site/parts";
import { Button } from "@/components/ui/button";
import { useBusinessSettings, useSiteContent } from "@/features/content/api";
import { usePageMeta } from "@/hooks/usePageMeta";
import { BRAND } from "@/lib/constants";
import { mapLinks } from "@/lib/maps";

/** The venue's Facebook page, where guests message the team. The link saved in Settings is used when there is one. */
const FACEBOOK_PAGE = "https://www.facebook.com/profile.php?id=61591684541021";

const quietLink = "link-quiet pb-0.5 text-charcoal";

/** One contact detail: an icon, what the detail is, and the detail itself. */
function Detail({ icon: Icon, label, children }: { icon: LucideIcon; label: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-4">
      <span className="grid size-10 shrink-0 place-items-center rounded-full bg-gold-wash text-gold-deep" aria-hidden>
        <Icon className="size-[18px]" strokeWidth={1.75} />
      </span>
      <div className="min-w-0 flex-1">
        <dt className="text-[13px] text-muted">{label}</dt>
        <dd className="mt-0.5 text-base leading-relaxed text-charcoal">{children}</dd>
      </div>
    </div>
  );
}

/** Ways to reach the venue, other than its address. A detail not entered in Settings is left out. */
function ContactDetailsGrid({ contact }: { contact: ContactInfo }) {
  return (
    <dl className="flex flex-col gap-x-14 gap-y-7 text-left sm:flex-row sm:flex-wrap sm:justify-center">
      {contact.phone ? (

        <Detail icon={Phone} label="Phone">
          {contact.phoneHref ? (
            <a href={contact.phoneHref} className={quietLink}>
              {contact.phone}
            </a>
          ) : (
            contact.phone
          )}
        </Detail>
      ) : null}
      {contact.email ? (
        <Detail icon={Mail} label="Email">
          <a href={`mailto:${contact.email}`} className={`${quietLink} break-all`}>
            {contact.email}
          </a>
        </Detail>
      ) : null}
      {contact.hours.length > 0 ? (
        <Detail icon={Clock} label="Business hours">
          <ul className="space-y-1">
            {contact.hours.map((row, index) => (
              <li key={`${row.label}-${index}`} className="flex flex-wrap justify-between gap-x-6">
                <span>{row.label}</span>
                <span className="text-muted">{row.hours}</span>
              </li>
            ))}
          </ul>
        </Detail>
      ) : null}
      {contact.facebookUrl || contact.instagramUrl ? (
        <Detail icon={Share2} label="Social media">
          <span className="flex flex-wrap gap-x-6 gap-y-1">
            {contact.facebookUrl ? (
              <a href={contact.facebookUrl} target="_blank" rel="noopener noreferrer" className={quietLink}>
                Facebook
              </a>
            ) : null}
            {contact.instagramUrl ? (
              <a href={contact.instagramUrl} target="_blank" rel="noopener noreferrer" className={quietLink}>
                Instagram
              </a>
            ) : null}
          </span>
        </Detail>
      ) : null}
    </dl>
  );
}

export default function ContactPage() {
  const { content } = useSiteContent();
  usePageMeta({ title: "Contact", description: content.contact_intro.body });
  const settingsQuery = useBusinessSettings();
  const contact = useContactInfo();
  const { settings } = settingsQuery;
  const map = mapLinks(contact.mapUrl, BRAND.name);
  const directionsUrl = map?.directionsUrl ?? contact.mapUrl;
  const hasOtherDetails = Boolean(
    contact.phone || contact.email || contact.hours.length || contact.facebookUrl || contact.instagramUrl,
  );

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
        ) : hasOtherDetails ? (
          <section className="mt-14 w-full max-w-5xl border-t border-line pt-10" aria-label="Contact details">
            <ContactDetailsGrid contact={contact} />
          </section>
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
