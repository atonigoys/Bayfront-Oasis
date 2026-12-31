import { MapPin, Phone } from "lucide-react";
import type * as React from "react";
import { Link } from "react-router";
import { useBusinessSettings, useSiteContent } from "@/features/content/api";
import { BRAND, isStockImage } from "@/lib/constants";
import { todayInManila } from "@/lib/dates";
import { policies, type PolicyId, useContactInfo, useSiteEventTypes } from "./content";
import { FullLogo } from "./parts";

const hoverGold = "transition-[background-size,color] duration-300 hover:text-gold-soft";
const contactLink = `link-quiet pb-0.5 text-ivory/90 ${hoverGold}`;
const contactIcon = "mt-[0.3rem] size-4 shrink-0 text-gold";

/** The policy names as they are written in the footer. */
const policyLabels: Record<PolicyId, string> = {
  "reservation-policy": "Reservation Policy",
  privacy: "Privacy Policy",
  terms: "Terms of Use",
};

/** The Facebook "f". The icon set used elsewhere does not include brand marks. */
function FacebookIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden>
      <path d="M13.5 21v-7.5h2.6l.4-3h-3V8.6c0-.9.3-1.5 1.6-1.5h1.6V4.4c-.3 0-1.2-.1-2.3-.1-2.3 0-3.9 1.4-3.9 4v2.2H7.9v3h2.6V21h3z" />
    </svg>
  );
}

function ContactRow({ icon, children }: { icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <li className="flex justify-center gap-3 md:justify-start">
      {icon}
      <span className="min-w-0 text-left">{children}</span>
    </li>
  );
}

/** The foot of every public page: the brand, how to find and reach the venue, and the policies. */
export function SiteFooter() {
  const { settings, isPending: settingsPending } = useBusinessSettings();
  const { content, isPending: contentPending } = useSiteContent();
  const contact = useContactInfo();
  const year = todayInManila().slice(0, 4);
  const legalName = settings.legal_name?.trim() || BRAND.legalName;
  const { eventTypes } = useSiteEventTypes();
  // The note stays for as long as any bundled photograph is still standing in somewhere on the site.
  const usingPlaceholderPhotos =
    !contentPending &&
    ([
      content.home_hero.image_url,
      content.home_intro.image_url,
      content.dining_intro.image_url,
      content.events_intro.image_url,
      content.about.image_url,
      content.about.secondary_image_url,
    ].some(isStockImage) ||
      eventTypes.some((event) => isStockImage(event.image_url)));
  const hasContact = Boolean(contact.address || contact.phone || contact.facebookUrl);

  return (
    <footer className="no-print bg-espresso text-ivory">
      <div className="h-px bg-gradient-to-r from-transparent via-gold/60 to-transparent" aria-hidden />

      <div className="container-site flex flex-col items-center gap-8 py-10 text-center md:flex-row md:justify-between md:gap-12 md:text-left">
        <div className="flex flex-col items-center gap-5 sm:flex-row sm:gap-6">
          <Link to="/" className="inline-flex shrink-0" aria-label={`${BRAND.name}, home`}>
            <FullLogo plate className="p-2.5" imageClassName="h-16" />
          </Link>
          <p className="max-w-[24ch] font-serif text-xl leading-snug text-ivory">{BRAND.tagline}</p>
        </div>

        {hasContact ? (
          <address className="not-italic">
            <ul className="space-y-3 text-[15px] leading-relaxed">
              {contact.address ? (
                <ContactRow icon={<MapPin className={contactIcon} aria-hidden />}>
                  <span className="sr-only">Location: </span>
                  {contact.mapUrl ? (
                    <a
                      href={contact.mapUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={`block max-w-[36ch] whitespace-pre-line text-ivory/90 underline-offset-4 hover:underline ${hoverGold}`}
                    >
                      {contact.address}
                    </a>
                  ) : (
                    <span className="block max-w-[36ch] whitespace-pre-line text-ivory/90">{contact.address}</span>
                  )}
                </ContactRow>
              ) : null}
              {contact.phone ? (
                <ContactRow icon={<Phone className={contactIcon} aria-hidden />}>
                  <span className="sr-only">Phone: </span>
                  {contact.phoneHref ? (
                    <a href={contact.phoneHref} className={contactLink}>
                      {contact.phone}
                    </a>
                  ) : (
                    <span className="text-ivory/90">{contact.phone}</span>
                  )}
                </ContactRow>
              ) : null}
              {contact.facebookUrl ? (
                <ContactRow icon={<FacebookIcon className={contactIcon} />}>
                  <a href={contact.facebookUrl} target="_blank" rel="noopener noreferrer" className={contactLink}>
                    Facebook
                  </a>
                </ContactRow>
              ) : null}
            </ul>
          </address>
        ) : settingsPending ? null : (
          <p className="max-w-[34ch] text-[15px] leading-relaxed text-ivory/75">
            Contact details will be listed here. Until then, send a{" "}
            <Link to="/reserve" className="text-ivory underline underline-offset-4 hover:no-underline">
              reservation request
            </Link>{" "}
            online.
          </p>
        )}
      </div>

      <div className="border-t border-ivory/10">
        <div className="container-site flex flex-col items-center gap-x-8 gap-y-2.5 py-4 text-center text-[13px] text-ivory/60 md:flex-row md:flex-wrap md:justify-between md:text-left">
          <p>
            © {year} {legalName}
          </p>
          <nav aria-label="Policies">
            <ul className="flex flex-wrap justify-center gap-x-6 gap-y-1.5">
              {policies.map((item) => (
                <li key={item.id}>
                  <Link to={item.to} className={`link-quiet pb-0.5 text-ivory/75 ${hoverGold}`}>
                    {policyLabels[item.id]}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          {usingPlaceholderPhotos ? (
            <p className="md:basis-full">Photographs shown are placeholders until venue photography is added.</p>
          ) : null}
        </div>
      </div>
    </footer>
  );
}
