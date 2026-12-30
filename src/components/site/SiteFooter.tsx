import { Link } from "react-router";
import { useBusinessSettings, useSiteContent } from "@/features/content/api";
import { BRAND, isStockImage } from "@/lib/constants";
import { todayInManila } from "@/lib/dates";
import { useContactInfo } from "./content";
import { ContactDetails, FullLogo } from "./parts";
import { siteNavigation } from "./SiteHeader";

const footerLink = "link-quiet pb-0.5 text-ivory/85 hover:text-ivory";
const footerHeading = "font-serif text-lg text-gold-soft";

export function SiteFooter() {
  const { settings } = useBusinessSettings();
  const { content } = useSiteContent();
  const contact = useContactInfo();
  const year = todayInManila().slice(0, 4);
  const legalName = settings.legal_name?.trim() || BRAND.legalName;
  const usingPlaceholderPhotos = isStockImage(content.home_hero.image_url);

  return (
    <footer className="no-print bg-espresso text-ivory">
      <div className="h-px bg-gradient-to-r from-transparent via-gold/60 to-transparent" aria-hidden />
      <div className="container-site grid gap-x-12 gap-y-12 py-16 sm:grid-cols-2 lg:grid-cols-[1.5fr_0.8fr_0.9fr_1.3fr] lg:py-20">
        <div className="sm:col-span-2 lg:col-span-1">
          <Link to="/" className="inline-flex" aria-label={`${BRAND.name}, home`}>
            <FullLogo plate imageClassName="h-32" />
          </Link>
          <p className="mt-5 max-w-[26ch] font-serif text-[1.35rem] leading-snug text-ivory">{BRAND.tagline}</p>        </div>

        <nav aria-label="Footer">
          <h2 className={footerHeading}>Explore</h2>
          <ul className="mt-5 space-y-2.5 text-[15px]">
            {siteNavigation.map((item) => (
              <li key={item.to}>
                <Link to={item.to} className={footerLink}>
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <nav aria-label="Reservations">
          <h2 className={footerHeading}>Reservations</h2>
          <ul className="mt-5 space-y-2.5 text-[15px]">
            <li>
              <Link to="/reserve?type=dining" className={footerLink}>
                Reserve a table
              </Link>
            </li>
            <li>
              <Link to="/reserve?type=event" className={footerLink}>
                Plan an event
              </Link>
            </li>
            <li>
              <Link to="/reservation" className={footerLink}>
                Check a reservation
              </Link>
            </li>
          </ul>
        </nav>

        <div>
          <h2 className={footerHeading}>Visit us</h2>
          {contact.hasAny ? (
            <ContactDetails info={contact} tone="dark" className="mt-5" />
          ) : (
            <p className="mt-5 max-w-[34ch] text-[15px] leading-relaxed text-ivory/75">
              Contact details will be listed here. Until then, send a{" "}
              <Link to="/reserve" className="text-ivory underline underline-offset-4 hover:no-underline">
                reservation request
              </Link>{" "}
              online.
            </p>
          )}
        </div>
      </div>

      <div className="border-t border-ivory/15">
        <div className="container-site flex flex-col gap-3 py-6 text-[13px] text-ivory/65 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
          <p>
            © {year} {legalName}
          </p>
          {usingPlaceholderPhotos ? <p>Photographs shown are placeholders until venue photography is added.</p> : null}
        </div>
      </div>
    </footer>
  );
}
