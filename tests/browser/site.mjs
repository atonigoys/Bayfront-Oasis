// Starts the website on this computer and opens it in a real browser, with the backend faked.
//
// Nothing here can reach a real database. The site is started with a backend address that
// does not exist (it ends in ".invalid", which never resolves), and every request the page
// makes to it is answered by this file. A request to anywhere else on the internet is blocked.
// Reservation requests "sent" by a test are only recorded in `site.sent`.
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import { createServer } from "vite";

const FAKE_BACKEND = "https://ep-browser-test.bayfront.invalid/neondb";

const photo = (name) => `/images/venue/${name}.webp`;
const stamp = "2026-12-01T00:00:00+00:00";

/** What the faked Data API returns for each table the public pages read. */
const tables = {
  business_settings: [
    {
      id: 1,
      business_name: "Bayfront Oasis",
      legal_name: "Bayfront-Oasis Events Place & Resto Bar",
      logo_url: null,
      address: "Cataingan, Masbate",
      phone: null,
      email: null,
      facebook_url: null,
      instagram_url: null,
      map_url: null,
      opening_hours: [],
      tin: null,
      receipt_footer: null,
      reservations_enabled: true,
      reservation_notice: null,
      sample_data_loaded: false,
      updated_by: null,
      updated_at: stamp,
    },
  ],
  site_content: [],
  event_types: [
    { id: "11111111-1111-4111-8111-111111111111", slug: "weddings", name: "Weddings", summary: "Ceremonies and receptions by the water.", description: "", image_url: null, min_guests: null, max_guests: null, is_published: true, sort_order: 10, created_at: stamp, updated_at: stamp },
    { id: "22222222-2222-4222-8222-222222222222", slug: "anniversaries", name: "Anniversaries", summary: "An evening set aside.", description: "", image_url: null, min_guests: null, max_guests: null, is_published: true, sort_order: 20, created_at: stamp, updated_at: stamp },
  ],
  event_packages: [],
  gallery_images: [
    ["waterfront-tables-by-the-bay", "waterfront", "Tables by the bay", 1672, 941],
    ["event-floral-stage-by-the-sea", "events", "A birthday stage by the sea", 1600, 816],
    ["venue-lounge-night", "venue", "The lounge at night", 2048, 1152],
    ["event-table-flowers-closeup", "events", "Table flowers", 1600, 1068],
    ["venue-buffet-hall-lanterns", "venue", "The buffet hall", 1536, 1024],
  ].map(([name, category, caption, width, height], index) => ({
    id: `33333333-3333-4333-8333-33333333333${index}`,
    image_url: photo(name),
    caption,
    category,
    width,
    height,
    is_published: true,
    is_sample: false,
    sort_order: (index + 1) * 10,
    created_at: stamp,
    updated_at: stamp,
  })),
};

function base64url(value) {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

/** A visitor token in the shape the site expects. It is signed by nobody and opens nothing. */
function visitorToken() {
  const expires = Math.floor(Date.now() / 1000) + 3600;
  return { token: `${base64url({ alg: "none", typ: "JWT" })}.${base64url({ sub: "browser-test", role: "anonymous", exp: expires })}.test`, expires_at: expires };
}

export async function startSite() {
  // Set before the site starts, so it wins over .env.local and the site never learns a real address.
  process.env.VITE_NEON_URL = FAKE_BACKEND;
  process.env.VITE_NEON_FUNCTION_URL = "https://br-browser-test.bayfront.invalid";

  const server = await createServer({
    root: fileURLToPath(new URL("../../", import.meta.url)),
    logLevel: "error",
    server: { port: 5199, strictPort: false, host: "127.0.0.1" },
  });
  await server.listen();
  const address = server.httpServer.address();
  const origin = `http://127.0.0.1:${address.port}`;

  let browser;
  for (const channel of ["msedge", "chrome", undefined]) {
    try {
      browser = await chromium.launch({ channel, headless: true });
      break;
    } catch (error) {
      if (channel === undefined) throw new Error(`No browser could be started for the browser tests (tried Edge, Chrome and Playwright's own): ${error.message}`);
    }
  }

  const site = {
    origin,
    /** Every reservation request a page tried to send, as the arguments of create_booking_request. */
    sent: [],
    /** Requests that were blocked because they were not to this computer or the faked backend. */
    blocked: [],
    /** Every address the page has been at, to check nothing personal was put in one. */
    addresses: [],

    async open({ width = 1280, height = 900 } = {}) {
      const context = await browser.newContext({ viewport: { width, height }, timezoneId: "Asia/Manila" });
      await context.route("**/*", async (route) => {
        const request = route.request();
        const url = new URL(request.url());
        if (url.hostname === "127.0.0.1" || url.protocol === "data:" || url.protocol === "blob:") return route.continue();
        if (!url.hostname.endsWith(".invalid")) {
          site.blocked.push(request.url());
          return route.abort();
        }
        const cors = {
          "access-control-allow-origin": request.headers().origin ?? origin,
          "access-control-allow-credentials": "true",
          "access-control-allow-headers": "*",
          "access-control-allow-methods": "GET, POST, PATCH, DELETE, OPTIONS",
        };
        const json = (body, status = 200) => route.fulfill({ status, headers: cors, contentType: "application/json", body: JSON.stringify(body) });
        if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
        if (url.pathname.endsWith("/auth/token/anonymous")) return json(visitorToken());
        if (url.pathname.includes("/auth/")) return json(null);
        if (url.pathname.endsWith("/rest/v1/rpc/create_booking_request")) {
          const sent = request.postDataJSON();
          site.sent.push(sent);
          // A short wait, like a real connection, so a second press while sending can be tested.
          await new Promise((resolve) => setTimeout(resolve, 400));
          return json({
            reference: `RSV-TEST${String(site.sent.length).padStart(2, "0")}`,
            status: "pending",
            reservation_type: sent.p_reservation_type,
            event_date: sent.p_event_date,
            start_time: `${sent.p_start_time}:00`,
            guest_count: sent.p_guest_count,
            contact_name: sent.p_full_name,
            contact_email: sent.p_email,
          });
        }
        const table = /\/rest\/v1\/([a-z_]+)$/.exec(url.pathname)?.[1];
        const rows = (table && tables[table]) || [];
        // A request for exactly one row (business_settings) is answered with the row itself.
        const single = (request.headers().accept ?? "").includes("vnd.pgrst.object");
        return json(single ? (rows[0] ?? null) : rows);
      });
      const page = await context.newPage();
      page.on("framenavigated", (frame) => {
        if (frame === page.mainFrame()) site.addresses.push(frame.url());
      });
      page.setDefaultTimeout(15_000);
      return page;
    },

    async stop() {
      await browser?.close();
      await server.close();
    },
  };
  return site;
}
