import { Menu } from "lucide-react";
import { Dialog as DialogPrimitive } from "radix-ui";
import * as React from "react";
import { Link, NavLink, useLocation } from "react-router";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { useContactInfo } from "./content";
import { Wordmark } from "./parts";

export const siteNavigation = [
  { to: "/", label: "Home", end: true },
  { to: "/about", label: "About", end: false },
  { to: "/events", label: "Events", end: false },
  { to: "/dining", label: "Dining", end: false },
  { to: "/gallery", label: "Gallery", end: false },
  { to: "/contact", label: "Contact", end: false },
] as const;

/**
 * The site navigation. Over the home hero it is transparent with light text;
 * once the page scrolls, and on every other page, it sits on ivory.
 */
export function SiteHeader({ transparent }: { transparent: boolean }) {
  const [menuOpen, setMenuOpen] = React.useState(false);
  const location = useLocation();
  const contact = useContactInfo();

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
      <div className="container-site flex h-full items-center justify-end gap-4 lg:grid lg:grid-cols-[1fr_auto_1fr]">
        <nav aria-label="Main" className="hidden lg:block lg:[grid-column:2]">
          <ul className="flex items-center gap-8">
            {siteNavigation.map((item) => (
              <li key={item.to}>
                <NavLink
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) =>
                    cn(
                      "link-quiet pb-1 text-base transition-opacity",
                      isActive ? "[background-size:100%_1px]" : "opacity-85 hover:opacity-100",
                    )
                  }
                >
                  {item.label}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>

        <Button asChild variant={transparent ? "outline-light" : "primary"} className="lg:[grid-column:3] lg:justify-self-end">
          <Link to="/reserve">Reserve</Link>
        </Button>

        <button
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
        <SheetContent side="right" width="max-w-sm" className="bg-ivory text-espresso" aria-describedby={undefined}>
          <DialogPrimitive.Title className="sr-only">Menu</DialogPrimitive.Title>
          <div className="flex h-[var(--header-h,4rem)] shrink-0 items-center px-6">
            <Wordmark />
          </div>
          <nav aria-label="Main" className="scrollbar-quiet flex-1 overflow-y-auto px-6 pb-6 pt-4">
            <ul>
              {siteNavigation.map((item) => (
                <li key={item.to}>
                  <NavLink
                    to={item.to}
                    end={item.end}
                    className={({ isActive }) =>
                      cn(
                        "block py-2.5 font-serif text-[1.75rem] leading-tight",
                        isActive ? "text-gold-deep" : "text-espresso",
                      )
                    }
                  >
                    {item.label}
                  </NavLink>
                </li>
              ))}
            </ul>
            <div className="mt-8 space-y-3">
              <Button asChild size="lg" className="w-full">
                <Link to="/reserve">Reserve your experience</Link>
              </Button>
              <Button asChild variant="outline" size="lg" className="w-full">
                <Link to="/reservation">Check a reservation</Link>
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
