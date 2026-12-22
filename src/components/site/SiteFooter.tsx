import { Link } from "react-router";
import { useBusinessSettings, useSiteContent } from "@/features/content/api";
import { BRAND, isStockImage } from "@/lib/constants";
import { todayInManila } from "@/lib/dates";
import { useContactInfo } from "./content";
import { ContactDetails, FullLogo } from "./parts";
import { siteNavigation } from "./SiteHeader";

const footerLink = "link-quiet pb-0.5 text-ivory/85 hover:text-ivory";

export function SiteFooter() {
  const { settings } = useBusinessSettings();
  const { content } = useSiteContent();
  const contact = useContactInfo();
  const year = todayInManila().slice(0, 4);
  const legalName = settings.legal_name?.trim() || BRAND.legalName;
  const usingPlaceholderPhotos = isStockImage(content.home_hero.image_url);

  return (
    <footer className="no-print bg-espresso text-ivory">
      <div className="container-site grid gap-12 py-16 md:grid-cols-[1.3fr_1fr_1.2fr] lg:py-20">
        <div>
          <Link to="/" className="inline-flex" aria-label={`${BRAND.name}, home`}>
            <FullLogo plate imageClassName="h-32" />
          </Link>
          <p className="mt-4 max-w-[28ch] font-serif text-xl leading-snug text-ivory/80">{content.home_hero.tagline}</p>
        </div>

        <nav aria-label="Footer">
          <ul className="space-y-2.5 text-[15px]">
            {siteNavigation.map((item) => (
              <li key={item.to}>
                <Link to={item.to} className={footerLink}>
                  {item.label}
                </Link>
              </li>
            ))}
            <li className="pt-3">
              <Link to="/reserve" className={footerLink}>
                Reserve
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
          {contact.hasAny ? (
            <ContactDetails info={contact} tone="dark" />
          ) : (
            <p className="max-w-[34ch] text-[15px] leading-relaxed text-ivory/75">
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
          <Link to="/admin/login" className="underline-offset-4 hover:text-ivory hover:underline">
            Staff sign in
          </Link>
        </div>
      </div>
    </footer>
  );
}
