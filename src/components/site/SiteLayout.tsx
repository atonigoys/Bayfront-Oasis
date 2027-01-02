import * as React from "react";
import { Link, Outlet, useLocation, useNavigationType } from "react-router";
import { useAuth } from "@/features/auth/AuthProvider";
import { useBusinessSettings } from "@/features/content/api";
import { AnnouncementBar } from "./AnnouncementBar";
import { SectionLoading } from "./parts";
import { SiteFooter } from "./SiteFooter";
import { SiteHeader } from "./SiteHeader";

/** Pages that open with a dark, full-bleed photograph the navigation sits on top of. */
const heroPages = new Set(["/", "/about", "/events", "/dining", "/gallery"]);

function opensWithHero(pathname: string): boolean {
  return heroPages.has(pathname.replace(/\/+$/, "") || "/");
}

/** A reminder for signed-in staff that visitors do not see sample items. */
function PreviewRibbon() {
  const { status } = useAuth();
  const { settings } = useBusinessSettings();
  if (status !== "ready" || !settings.sample_data_loaded) return null;
  return (
    <div className="no-print border-b border-warning/20 bg-warning-wash text-warning">
      <div className="container-site flex flex-wrap items-center gap-x-4 gap-y-1 py-2 text-[13px]">
        <p>Preview: sample items are visible only to signed-in staff.</p>
        <Link to="/admin" className="font-medium underline underline-offset-4 hover:no-underline">
          Back to the dashboard
        </Link>
      </div>
    </div>
  );
}

/** The frame of the public website: announcement, navigation, the page, and the footer. */
export function SiteLayout() {
  const { pathname, hash } = useLocation();
  const navigationType = useNavigationType();
  const barsRef = React.useRef<HTMLDivElement>(null);
  const [scrolled, setScrolled] = React.useState(false);
  const overHero = opensWithHero(pathname);

  // New page: start at the top, or at the section named in the link. Back and
  // forward keep the position the browser restores.
  React.useEffect(() => {
    if (hash) {
      const target = document.getElementById(decodeURIComponent(hash.slice(1)));
      if (target) {
        target.scrollIntoView();
        if (target.tabIndex < 0 && target.id === "main") target.focus({ preventScroll: true });
        return;
      }
    }
    if (navigationType !== "POP") window.scrollTo({ top: 0, left: 0, behavior: "instant" });
  }, [pathname, hash, navigationType]);

  // The navigation turns solid once the hero has started to scroll under it.
  React.useEffect(() => {
    if (!overHero) {
      setScrolled(false);
      return;
    }
    const update = () => setScrolled(window.scrollY > (barsRef.current?.offsetHeight ?? 0) + 24);
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, [overHero]);

  return (
    <div className="flex min-h-dvh flex-col bg-ivory [--header-h:4rem] lg:[--header-h:4.75rem]">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[60] focus:rounded-sm focus:bg-espresso focus:px-4 focus:py-2.5 focus:text-sm focus:font-medium focus:text-ivory"
      >
        Skip to content
      </a>
      <div ref={barsRef}>
        <PreviewRibbon />
        <AnnouncementBar />
      </div>
      <SiteHeader transparent={overHero && !scrolled} home={pathname === "/"} />
      {/* The page is always at least a screen tall, so the footer is not on show while a page is
          still loading and then pushed away when it arrives. */}
      <main id="main" tabIndex={-1} className="min-h-svh flex-1 outline-none">
        <React.Suspense
          fallback={
            overHero ? (
              <div
                className={pathname === "/" ? "-mt-[var(--header-h)] min-h-svh bg-espresso" : "-mt-[var(--header-h)] min-h-[76svh] bg-espresso"}
                aria-busy="true"
              />
            ) : (
              <SectionLoading className="min-h-[60vh]" />
            )
          }
        >
          <Outlet />
        </React.Suspense>
      </main>
      <SiteFooter />
    </div>
  );
}
