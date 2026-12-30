import * as React from "react";
import { useLocation } from "react-router";
import { BRAND } from "@/lib/constants";
import { useDocumentTitle } from "./useDocumentTitle";

/** The description in index.html, used by pages that do not give their own. */
const DEFAULT_DESCRIPTION =
  "Bayfront Oasis is an events place and resto bar on the bay in Cataingan, Masbate. Reserve a table by the water or plan your celebration with us.";

function setMeta(attribute: "name" | "property", key: string, content: string) {
  let tag = document.head.querySelector<HTMLMetaElement>(`meta[${attribute}="${key}"]`);
  if (!tag) {
    tag = document.createElement("meta");
    tag.setAttribute(attribute, key);
    document.head.appendChild(tag);
  }
  tag.setAttribute("content", content);
}

/** One or two sentences of plain text: no gold-emphasis asterisks, no line breaks, not too long for a search result. */
function plain(text: string): string {
  const flat = text.replace(/\*/g, "").replace(/\s+/g, " ").trim();
  if (flat.length <= 170) return flat;
  const cut = flat.slice(0, 168);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), 120))}…`;
}

/** Asks search engines not to list the page it is used on. The request is withdrawn on leaving. */
function useNoIndex(active: boolean): void {
  React.useEffect(() => {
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
 * its own address, title and description in the tags that index.html sets for the home page.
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
    const fullTitle = title ? `${title} · ${BRAND.name}` : `${BRAND.name} · Events Place & Resto Bar`;
    const summary = plain(description?.trim() || DEFAULT_DESCRIPTION);

    let canonical = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!canonical) {
      canonical = document.createElement("link");
      canonical.rel = "canonical";
      document.head.appendChild(canonical);
    }
    canonical.href = url;
    setMeta("property", "og:url", url);
    setMeta("property", "og:title", fullTitle);
    setMeta("name", "description", summary);
    setMeta("property", "og:description", summary);
  }, [title, description, pathname]);
}
