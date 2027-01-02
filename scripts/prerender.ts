// Runs at the end of every build (it is a Vite plugin, see vite.config.ts).
//
// The website is one JavaScript app, so on its own every address would be served the same
// HTML file with the home page's title and link-preview details. Many link-preview and search
// crawlers do not run JavaScript, so they would show the home page's details for every page.
//
// This writes one HTML file per public page into the build (dist/about/index.html,
// dist/events/weddings/index.html, ...). Each is the same app, with that page's own title,
// description, canonical address and Open Graph tags already in its <head>. It also writes:
//   - dist/og/*.jpg     the picture shown with a shared link (1200 x 630)
//   - dist/404.html     served with a real 404 status for any address that is not a page
//   - dist/app.html     the plain app, served for the dashboard and the time clock
//   - dist/sitemap.xml  including the event pages
//
// Event pages and page wording come from the database, read here when the site is built, with
// the same public, read-only access a visitor's browser has. After an event is added or
// renamed in the dashboard, redeploy the site (Vercel > Deployments > Redeploy) to refresh
// these files. Until then the site itself is already up to date for visitors; only the details
// crawlers read are behind, and the address of a brand-new event answers "not found" to them.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import sharp from "sharp";
import { loadEnv, type Plugin } from "vite";
import { defaultSiteContent, fallbackEventTypes, mergeContent, siteContentKeys, type SiteContentMap } from "../src/features/content/defaults.ts";
import { responsiveImage, tallImage } from "../src/lib/responsive.ts";
import { LEAD_IMAGE_META } from "../src/lib/served.ts";
import { fullTitle, homeWordmark, leadLayouts, plainDescription, type PublicPage, publicPages, SITE_ORIGIN } from "../src/lib/seo.ts";
import type { EventType, GalleryImage } from "../src/types/domain";

type EventRow = Pick<EventType, "slug" | "name" | "summary" | "description" | "image_url">;
type GalleryRow = Pick<GalleryImage, "image_url" | "category">;

interface SiteData {
  content: SiteContentMap;
  events: EventRow[];
  gallery: GalleryRow[];
}

/** The addresses Neon Auth and the Data API answer on, worked out from VITE_NEON_URL the way the website does. */
function neonAddresses(neonUrl: string): { auth: string; rest: string } {
  const url = new URL(neonUrl);
  const [first, ...rest] = url.hostname.split(".");
  const path = url.pathname.replace(/\/+$/, "");
  const host = (service: string) => `${url.protocol}//${[first, service, ...rest].join(".")}${path}`;
  return { auth: `${host("neonauth")}/auth`, rest: `${host("apirest")}/rest/v1` };
}

/** Reads what the public pages show, as a visitor would: published rows only, nothing written. */
async function readSiteData(neonUrl: string): Promise<SiteData> {
  const { auth, rest } = neonAddresses(neonUrl);
  const tokenResponse = await fetch(`${auth}/token/anonymous`);
  if (!tokenResponse.ok) throw new Error(`the visitor token was refused (${tokenResponse.status})`);
  const { token } = (await tokenResponse.json()) as { token?: string };
  if (!token) throw new Error("no visitor token came back");

  async function rows<T>(query: string): Promise<T[]> {
    const response = await fetch(`${rest}/${query}`, { headers: { Authorization: `Bearer ${token}` } });
    if (!response.ok) throw new Error(`${query.split("?")[0]} could not be read (${response.status})`);
    return (await response.json()) as T[];
  }

  const [stored, events, gallery] = await Promise.all([
    rows<{ key: string; content: unknown }>("site_content?select=key,content"),
    rows<EventRow>("event_types?select=slug,name,summary,description,image_url&is_published=eq.true&order=sort_order.asc,name.asc"),
    rows<GalleryRow>("gallery_images?select=image_url,category&is_published=eq.true&order=sort_order.asc,created_at.asc"),
  ]);
  const byKey = new Map(stored.map((row) => [row.key, row.content]));
  const content = {} as Record<string, unknown>;
  for (const key of siteContentKeys) content[key] = mergeContent(key, byKey.get(key));
  return { content: content as unknown as SiteContentMap, events, gallery };
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** Replaces one tag in the page template. The build stops if index.html no longer has it, so a change there cannot go unnoticed. */
function swap(html: string, pattern: RegExp, replacement: string): string {
  if (!pattern.test(html)) throw new Error(`prerender: index.html no longer contains ${pattern}`);
  return html.replace(pattern, () => replacement);
}

/** <link rel="preload"> tags that start the page's opening photograph downloading before the app has loaded. */
function leadPreloads(page: PublicPage): string[] {
  if (!page.lead) return [];
  const layout = leadLayouts[page.lead];
  const wide = responsiveImage(page.image, layout.wideSizes);
  if (!wide.srcSet) return [];
  const tall = layout.tallMedia ? tallImage(page.image) : null;
  const link = (srcset: string, sizes: string, media: string | null) =>
    `<link rel="preload" as="image" fetchpriority="high" imagesrcset="${escapeHtml(srcset)}" imagesizes="${escapeHtml(sizes)}"${media ? ` media="${escapeHtml(media)}"` : ""} />`;
  if (tall && layout.tallMedia && layout.tallSizes) {
    return [link(tall.srcSet, layout.tallSizes, layout.tallMedia), link(wide.srcSet, layout.wideSizes, `not all and ${layout.tallMedia}`)];
  }
  return [link(wide.srcSet, layout.wideSizes, null)];
}

function wordmarkPreload(): string {
  const image = responsiveImage(homeWordmark.src, homeWordmark.sizes);
  return `<link rel="preload" as="image" fetchpriority="high" ${image.srcSet ? `imagesrcset="${escapeHtml(image.srcSet)}" imagesizes="${escapeHtml(homeWordmark.sizes)}"` : `href="${escapeHtml(image.src)}"`} />`;
}

/** The source file of the page shown at an address (see src/App.tsx). */
function pageModule(path: string): string {
  const names: Record<string, string> = {
    "/": "HomePage",
    "/about": "AboutPage",
    "/events": "EventsPage",
    "/dining": "DiningPage",
    "/gallery": "GalleryPage",
    "/contact": "ContactPage",
    "/reserve": "ReservePage",
    "/reservation": "ReservationStatusPage",
    "/policies": "PoliciesPage",
  };
  return `src/pages/site/${names[path] ?? (path.startsWith("/events/") ? "EventDetailPage" : "NotFoundPage")}.tsx`;
}

function pageHtml(template: string, page: PublicPage, ogImage: string, scripts: string[] = []): string {
  const title = escapeHtml(fullTitle(page.title));
  const description = escapeHtml(plainDescription(page.description));
  const url = `${SITE_ORIGIN}${page.path}`;
  let html = template;
  html = swap(html, /<title>[\s\S]*?<\/title>/, `<title>${title}</title>`);
  html = swap(html, /<meta\s+name="description"[\s\S]*?\/>/, `<meta name="description" content="${description}" />`);
  html = swap(html, /<link rel="canonical"[^>]*\/>/, `<link rel="canonical" href="${url}" />`);
  html = swap(html, /<meta property="og:title"[^>]*\/>/, `<meta property="og:title" content="${title}" />`);
  html = swap(html, /<meta\s+property="og:description"[\s\S]*?\/>/, `<meta property="og:description" content="${description}" />`);
  html = swap(html, /<meta property="og:url"[^>]*\/>/, `<meta property="og:url" content="${url}" />`);
  html = swap(
    html,
    /<meta property="og:image"[^>]*\/>/,
    [
      `<meta property="og:image" content="${SITE_ORIGIN}${ogImage}" />`,
      `<meta property="og:image:width" content="1200" />`,
      `<meta property="og:image:height" content="630" />`,
    ].join("\n    "),
  );
  html = swap(
    html,
    /<meta name="twitter:card"[^>]*\/>/,
    [
      `<meta name="twitter:card" content="summary_large_image" />`,
      `<meta name="twitter:title" content="${title}" />`,
      `<meta name="twitter:description" content="${description}" />`,
      `<meta name="twitter:image" content="${SITE_ORIGIN}${ogImage}" />`,
      ...(page.listed ? [] : [`<meta name="robots" content="noindex" />`]),
      ...leadPreloads(page),
      // The name across the home page's photograph is the largest thing in its first view.
      ...(page.lead === "home" ? [wordmarkPreload()] : []),
      // Lets the page show its opening photograph before the page copy has loaded (see src/lib/served.ts).
      ...(page.lead === "banner" || page.lead === "home" ? [`<meta name="${LEAD_IMAGE_META}" content="${escapeHtml(page.image)}" />`] : []),
      // These pages open on a dark photograph. Until the app has drawn it, the empty page is the
      // same dark brown and not the ivory of the rest of the site, so a refresh does not flash
      // light and then dark. The rule stops applying by itself once the app has filled the page.
      ...(page.lead === "banner" || page.lead === "home"
        ? [`<style>html:has(#root:empty){background-color:#24150d}html:has(#root:empty) body{background:transparent}</style>`]
        : []),
      // The page's own code, fetched alongside the app instead of after it has started.
      ...scripts
        .filter((file) => !template.includes(`/${file}"`))
        .map((file) => `<link rel="modulepreload" crossorigin href="/${file}" />`),
    ].join("\n    "),
  );
  return html;
}

/** The page served, with a 404 status, for any address that is not a page. The app then shows its not-found page. */
function notFoundHtml(template: string): string {
  let html = template;
  html = swap(html, /<title>[\s\S]*?<\/title>/, `<title>${escapeHtml(fullTitle("Page not found"))}</title>`);
  html = swap(html, /<link rel="canonical"[^>]*\/>/, `<meta name="robots" content="noindex" />`);
  html = swap(html, /<meta property="og:url"[^>]*\/>\s*/, "");
  html = swap(html, /<meta property="og:title"[^>]*\/>/, `<meta property="og:title" content="${escapeHtml(fullTitle("Page not found"))}" />`);
  return html;
}

export function prerenderPages(): Plugin {
  let outDir = "dist";
  let publicDir = "public";
  let mode = "production";
  let root = process.cwd();
  /** For each source file that is a page: the built files it needs, itself first. */
  const pageScripts = new Map<string, string[]>();

  return {
    name: "bayfront-prerender",
    apply: "build",
    configResolved(config) {
      outDir = join(config.root, config.build.outDir);
      publicDir = config.publicDir;
      mode = config.mode;
      root = config.root;
    },
    writeBundle(_options, bundle) {
      for (const chunk of Object.values(bundle)) {
        if (chunk.type !== "chunk" || !chunk.facadeModuleId) continue;
        const source = chunk.facadeModuleId.replace(/\\/g, "/");
        const at = source.indexOf("src/pages/site/");
        if (at < 0) continue;
        const needed = new Set<string>([chunk.fileName]);
        for (const file of needed) {
          const part = bundle[file];
          if (part?.type === "chunk") for (const name of part.imports) needed.add(name);
        }
        pageScripts.set(source.slice(at), [...needed]);
      }
    },
    async closeBundle() {
      const neonUrl = (loadEnv(mode, root, "VITE_").VITE_NEON_URL ?? "").trim().replace(/\/+$/, "");
      let data: SiteData;
      if (neonUrl) {
        try {
          data = await readSiteData(neonUrl);
        } catch (error) {
          // A site built without its event pages would answer "not found" for them, so stop here
          // and leave the version that is already online in place.
          throw new Error(
            `prerender: the published pages could not be read from the database, so the build was stopped: ${(error as Error).message}`,
          );
        }
      } else {
        // Not connected to a database: the same built-in pages the website itself shows in that case.
        data = { content: defaultSiteContent, events: fallbackEventTypes, gallery: [] };
      }

      const template = await readFile(join(outDir, "index.html"), "utf8");
      const pages = publicPages(data.content, data.events, data.gallery);

      // One link-preview picture per photograph in use: 1200 x 630 JPEG, which every service accepts.
      const ogFor = new Map<string, string>();
      const homeImage = pages[0].image;
      async function ogImage(source: string): Promise<string> {
        const known = ogFor.get(source);
        if (known) return known;
        const name = `${source.slice(source.lastIndexOf("/") + 1).replace(/\.[^.]+$/, "").replace(/[^A-Za-z0-9_-]+/g, "-") || "page"}.jpg`;
        const target = join(outDir, "og", name);
        try {
          const original = source.startsWith("/")
            ? await readFile(join(publicDir, source))
            : Buffer.from(await (await fetch(source)).arrayBuffer());
          await mkdir(dirname(target), { recursive: true });
          await sharp(original).resize(1200, 630, { fit: "cover", position: "attention" }).jpeg({ quality: 80, mozjpeg: true }).toFile(target);
          ogFor.set(source, `/og/${name}`);
        } catch (error) {
          if (source === homeImage) throw new Error(`prerender: the home page picture could not be prepared: ${(error as Error).message}`);
          console.warn(`prerender: ${source} could not be prepared for link previews; the home page picture is used instead.`);
          ogFor.set(source, await ogImage(homeImage));
        }
        return ogFor.get(source) as string;
      }

      for (const page of pages) {
        const html = pageHtml(template, page, await ogImage(page.image), pageScripts.get(pageModule(page.path)));
        const file = page.path === "/" ? join(outDir, "index.html") : join(outDir, page.path, "index.html");
        await mkdir(dirname(file), { recursive: true });
        await writeFile(file, html);
      }
      await writeFile(join(outDir, "404.html"), notFoundHtml(template));
      // The dashboard and the time clock are served this plain copy of the app (see vercel.json):
      // not for search engines, and without the home page's photograph being fetched.
      await writeFile(join(outDir, "app.html"), swap(template, /<link rel="canonical"[^>]*\/>/, `<meta name="robots" content="noindex" />`));

      const listed = pages.filter((page) => page.listed);
      await writeFile(
        join(outDir, "sitemap.xml"),
        [
          `<?xml version="1.0" encoding="UTF-8"?>`,
          `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">`,
          ...listed.map((page) => `  <url><loc>${SITE_ORIGIN}${page.path}</loc></url>`),
          `</urlset>`,
          "",
        ].join("\n"),
      );

      console.log(
        `prerender: ${pages.length} pages (${data.events.length} events${neonUrl ? "" : ", built-in list: no database connected"}), ${new Set(ogFor.values()).size} link-preview pictures, 404.html, sitemap.xml`,
      );
    },
  };
}
