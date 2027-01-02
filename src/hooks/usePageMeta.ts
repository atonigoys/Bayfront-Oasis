import * as React from "react";
import { useLocation } from "react-router";
import { fullTitle, plainDescription } from "@/lib/seo";
import { useDocumentTitle } from "./useDocumentTitle";

function setMeta(attribute: "name" | "property", key: string, content: string) {
  let tag = document.head.querySelector<HTMLMetaElement>(`meta[${attribute}="${key}"]`);
  if (!tag) {
    tag = document.createElement("meta");
    tag.setAttribute(attribute, key);
    document.head.appendChild(tag);
  }
  tag.setAttribute("content", content);
}

/**
 * Asks search engines not to list the page it is used on. The request is withdrawn on leaving.
 * A page that should be listed also removes a request left in the HTML it was served with:
 * the not-found page is served for any address the build did not know, which can include an
 * event added since.
 */
function useNoIndex(active: boolean): void {
  React.useEffect(() => {
    for (const served of document.head.querySelectorAll('meta[name="robots"]')) served.remove();
    if (!active) return;
    const tag = document.createElement("meta");
    tag.name = "robots";
    tag.content = "noindex";
    document.head.appendChild(tag);
    return () => tag.remove();
  }, [active]);
}

/**
 * What a public page tells browsers and search engines about itself: the tab title, and
 * its own address, title and description. The HTML each page is served with already carries
 * these (see scripts/prerender.ts and src/lib/seo.ts); this keeps them right while browsing.
 */
export function usePageMeta({
  title,
  description,
  noindex = false,
}: {
  /** Leave empty on the home page. */
  title?: string | null;
  description?: string | null;
  noindex?: boolean;
}): void {
  useDocumentTitle(title);
  useNoIndex(noindex);
  const { pathname } = useLocation();

  React.useEffect(() => {
    const path = pathname.replace(/\/+$/, "") || "/";
    const url = `${window.location.origin}${path}`;
    const summary = plainDescription(description);

    let canonical = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!canonical) {
      canonical = document.createElement("link");
      canonical.rel = "canonical";
      document.head.appendChild(canonical);
    }
    canonical.href = url;
    setMeta("property", "og:url", url);
    setMeta("property", "og:title", fullTitle(title));
    setMeta("name", "twitter:title", fullTitle(title));
    setMeta("name", "description", summary);
    setMeta("property", "og:description", summary);
    setMeta("name", "twitter:description", summary);
  }, [title, description, pathname]);
}
