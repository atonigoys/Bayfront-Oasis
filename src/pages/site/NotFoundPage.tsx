import { Link, useLocation } from "react-router";
import { Button } from "@/components/ui/button";
import { usePageMeta } from "@/hooks/usePageMeta";

/**
 * Shown for any address that does not match a page. It is used both on the
 * public website and inside the dashboard frame, so it carries no layout of
 * its own and adapts its way back to where the reader is.
 */
export function NotFound({
  title = "This page could not be found",
  message = "The address may be mistyped, or the page may have moved.",
}: {
  title?: string;
  message?: string;
}) {
  const { pathname } = useLocation();
  const inDashboard = pathname.startsWith("/admin");
  return (
    <div className="mx-auto max-w-xl px-6 py-24 text-center sm:py-32">
      <h1 className="font-serif text-[clamp(2rem,5vw,3rem)] leading-tight text-espresso">{title}</h1>
      <p className="mx-auto mt-4 max-w-[44ch] text-base leading-relaxed text-muted">{message}</p>
      <div className="mt-8 flex flex-wrap justify-center gap-3">
        {inDashboard ? (
          <>
            <Button asChild>
              <Link to="/admin">Go to the dashboard overview</Link>
            </Button>
            <Button asChild variant="outline">
              <Link to="/">View the website</Link>
            </Button>
          </>
        ) : (
          <>
            <Button asChild>
              <Link to="/">Go to the home page</Link>
            </Button>
            <Button asChild variant="outline">
              <Link to="/reserve?type=dining">Reserve a Table</Link>
            </Button>
          </>
        )}
      </div>
    </div>
  );
}

export default function NotFoundPage() {
  // An address that leads nowhere should not be listed by search engines.
  usePageMeta({ title: "Page not found", noindex: true });
  return <NotFound />;
}
