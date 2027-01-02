/**
 * What the served page says about itself. When the site is built, each public page is written
 * with the address of its opening photograph (see scripts/prerender.ts), so the photograph can
 * be shown at once instead of after the page copy has been read from the database.
 *
 * It is only a first answer, for the page the visitor arrived on. Once the page copy has
 * loaded, what the database says is used, as everywhere else.
 */
export const LEAD_IMAGE_META = "bayfront:lead-image";

const path = (value: string) => value.replace(/\/+$/, "") || "/";

const arrival =
  typeof document === "undefined"
    ? null
    : {
        path: path(window.location.pathname),
        image: document.querySelector<HTMLMetaElement>(`meta[name="${LEAD_IMAGE_META}"]`)?.content || null,
      };

/** The opening photograph the served page named, if the visitor is still on the page they arrived on. */
export function servedLeadImage(): string | null {
  if (!arrival?.image || path(window.location.pathname) !== arrival.path) return null;
  return arrival.image;
}
