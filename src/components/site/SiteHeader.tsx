import { Menu } from "lucide-react";
import { Dialog as DialogPrimitive } from "radix-ui";
import * as React from "react";
import { Link, useLocation } from "react-router";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent } from "@/components/ui/dialog";
import { useBusinessSettings } from "@/features/content/api";
import { BRAND } from "@/lib/constants";
import { responsiveImage } from "@/lib/responsive";
import { cn } from "@/lib/utils";
import { actions, useContactInfo, useHasGallery } from "./content";
import { Wordmark } from "./parts";

export const siteNavigation = [
  { to: "/", label: "Home", end: true },
  { to: "/events", label: "Events", end: false },
  { to: "/dining", label: "Dining", end: false },
  { to: "/gallery", label: "Gallery", end: false },
  { to: "/contact", label: "Contact", end: false },
  { to: "/about", label: "About", end: false },
] as const;

/** True when the link is for the page being shown, or for a page under it. */
function isCurrent(item: { to: string; end: boolean }, pathname: string): boolean {
  const path = pathname.replace(/\/+$/, "") || "/";
  return path === item.to || (!item.end && path.startsWith(`${item.to}/`));
}

/** The navigation as visitors see it: the Gallery link appears once there is a photograph to show. */
export function useSiteNavigation() {
  const hasGallery = useHasGallery();
  return siteNavigation.filter((item) => item.to !== "/gallery" || hasGallery);
}

/**
 * The site navigation. Over the home hero it is transparent with light text;
 * once the page scrolls, and on every other page, it sits on ivory.
 */
export function SiteHeader({ transparent, home = false }: { transparent: boolean; home?: boolean }) {
  const [menuOpen, setMenuOpen] = React.useState(false);
  const menuButton = React.useRef<HTMLButtonElement>(null);
  const location = useLocation();
  const contact = useContactInfo();
  const { settings } = useBusinessSettings();
  const navigation = useSiteNavigation();
  // The home hero carries the large logo itself, so the small one waits there until the page scrolls.
  const hideLogo = transparent && home;
  // Someone already on the reservation form does not need a button that leads to it.
  const onReservePage = location.pathname.replace(/\/+$/, "") === "/reserve";

  // Close the mobile menu whenever the page changes.
  React.useEffect(() => {
    setMenuOpen(false);
  }, [location.pathname, location.search]);

  return (
    <header
      className={cn(
        "no-print sticky top-0 z-40 h-[var(--header-h)] border-b transition-[background-color,border-color,color] duration-300",
        transparent
          ? "border-transparent bg-transparent text-ivory"
          : "border-line bg-ivory/95 text-espresso backdrop-blur-sm",
      )}
    >
      <div className="container-site flex h-full items-center gap-4 lg:grid lg:grid-cols-[1fr_auto_1fr]">
        {/* Over the home hero the large logo is already on the photograph, so the small one waits until the page scrolls. */}
        <Link
          to="/"
          aria-label={`${BRAND.name}, home`}
          aria-hidden={hideLogo || undefined}
          tabIndex={hideLogo ? -1 : undefined}
          className={cn(
            "mr-auto flex items-center gap-3 transition-opacity duration-300 lg:mr-0 lg:justify-self-start",
            hideLogo && "pointer-events-none opacity-0",
          )}
        >
          <Wordmark />
          {settings.logo_url ? null : (
            <img
              {...responsiveImage(transparent ? BRAND.wordmarkLight : BRAND.wordmark, "165px")}
              alt=""
              width={1400}
              height={272}
              className="hidden h-7 w-auto sm:block xl:h-8"
            />
          )}
        </Link>

        <nav aria-label="Main" className="hidden lg:block lg:[grid-column:2]">
          <ul className="flex items-center gap-5 xl:gap-9">
            {navigation.map((item) => (
              <li key={item.to}>
                <Link
                  to={item.to}
                  aria-current={isCurrent(item, location.pathname) ? "page" : undefined}
                  className={cn(
                    "link-nav pb-1.5 text-base",
                    isCurrent(item, location.pathname) ? "" : "opacity-85 hover:opacity-100",
                  )}
                >
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        {onReservePage ? null : (
          <Button asChild variant="gold" className="px-5 lg:[grid-column:3] lg:justify-self-end">
            <Link to="/reserve">Reserve</Link>
          </Button>
        )}

        <button
          ref={menuButton}
          type="button"
          className={cn(
            "-mr-2 grid size-10 place-items-center rounded-sm transition-colors lg:hidden",
            transparent ? "hover:bg-ivory/10" : "hover:bg-sand",
          )}
          onClick={() => setMenuOpen(true)}
          aria-label="Open the menu"
          aria-haspopup="dialog"
          aria-expanded={menuOpen}
        >
          <Menu className="size-5" aria-hidden />
        </button>
      </div>

      <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
        <SheetContent
          side="right"
          width="max-w-sm"
          className="bg-ivory text-espresso"
          aria-describedby={undefined}
          onCloseAutoFocus={(event) => {
            // The menu is opened by a plain button, not a dialog trigger, so where the keyboard
            // returns to has to be said here; otherwise it is left on the page body. This holds
            // however the menu closes: Escape, its close button, or choosing a link.
            event.preventDefault();
            menuButton.current?.focus({ preventScroll: true });
          }}
        >
          <DialogPrimitive.Title className="sr-only">Menu</DialogPrimitive.Title>
          <div className="flex h-[var(--header-h,4rem)] shrink-0 items-center px-6">
            <Wordmark />
          </div>
          <nav aria-label="Main" className="scrollbar-quiet flex-1 overflow-y-auto px-6 pb-6 pt-4">
            <ul>
              {navigation.map((item) => (
                <li key={item.to}>
                  <Link
                    to={item.to}
                    aria-current={isCurrent(item, location.pathname) ? "page" : undefined}
                    className={cn(
                      "block py-2.5 font-serif text-[1.75rem] leading-tight",
                      isCurrent(item, location.pathname) ? "text-gold-deep" : "text-espresso",
                    )}
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
            <div className="mt-8 space-y-3">
              <Button asChild variant="gold" size="lg" className="w-full">
                <Link to={actions.table.to}>{actions.table.label}</Link>
              </Button>
              <Button asChild variant="outline" size="lg" className="w-full">
                <Link to={actions.event.to}>{actions.event.label}</Link>
              </Button>
              <Button asChild variant="ghost" size="lg" className="w-full">
                <Link to={actions.status.to}>{actions.status.label}</Link>
              </Button>
            </div>
            {contact.phone || contact.email ? (
              <p className="mt-8 space-y-1 text-[15px] text-muted">
                {contact.phone ? (
                  <span className="block">
                    {contact.phoneHref ? (
                      <a href={contact.phoneHref} className="text-charcoal underline-offset-4 hover:underline">
                        {contact.phone}
                      </a>
                    ) : (
                      contact.phone
                    )}
                  </span>
                ) : null}
                {contact.email ? (
                  <span className="block">
                    <a href={`mailto:${contact.email}`} className="break-all text-charcoal underline-offset-4 hover:underline">
                      {contact.email}
                    </a>
                  </span>
                ) : null}
              </p>
            ) : null}
          </nav>
        </SheetContent>
      </Sheet>
    </header>
  );
}
