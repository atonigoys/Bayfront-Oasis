# Bayfront Oasis

The website and business management platform for Bayfront-Oasis Events Place & Resto Bar.

- **Public website** at `/`: home, about, events and celebrations, dining menu, gallery, contact, online reservation requests and a reservation status lookup.
- **Dashboard** at `/admin`: reservations, sales transactions, customers, menu, event packages, expenses, revenue analytics, financial performance, reports (PDF, Excel, print), website content, staff, audit log and settings.

Built with React, TypeScript, Tailwind CSS, Radix UI components in the shadcn/ui style, Lucide icons and Recharts. The backend is **Neon**: Postgres holds the records and enforces the business rules and permissions, with Neon Auth for sign-in and Neon Object Storage for files (see [neon/README.md](neon/README.md)).

## Run it on your computer

You need Node.js 22 or newer.

```
npm install
npm run dev
```

Copy `.env.example` to `.env.local` first; it points to the Neon `dev` branch, which is separate from the live site's data. Then open http://localhost:5173. `VITE_*` variables already set in the terminal override `.env.local`, so check them if the wrong records appear.

This computer has no system-wide Node.js, so a portable copy sits in `.tools/` (it is not part of the repository). `run.cmd` uses it for you:

```
run                 starts the development server
run build           builds the site into dist\
run test            runs the tests
```

On first use, open `/admin`: it asks you to create the owner account.

## Put it online (once)

1. **Set up the Neon branch.** Follow [neon/README.md](neon/README.md).
2. **Tell the website where the backend is.** Set `VITE_NEON_URL` and `VITE_NEON_FUNCTION_URL` in the hosting provider's environment settings (on Vercel: Project → Settings → Environment Variables). The live site uses the `production` branch. The addresses are built into the site, so redeploy after changing them.
3. **Build and deploy the website:** `npm run build` produces `dist/`.
4. **Create the owner account.** Open `/admin`. The first visit shows a one-time form that creates the first administrator. After that, add staff from **Staff** in the dashboard.

A build made without `VITE_NEON_URL` still shows the public website with its default text and placeholder photographs; online reservations then say they are not connected yet, and `/admin` explains how to connect the backend.

### Trying it with sample data

**Settings → Sample data → Load sample data** adds demonstration customers, reservations, sales, expenses and menu items so the dashboards can be explored. Every such record is marked "Sample", the dashboard shows a banner while they are loaded, reports and exports say they include sample data, website visitors never see them, and **Remove sample data** deletes them all without touching real records.

## Who can do what

| | Staff | Administrator |
|---|---|---|
| Reservations: create, edit, confirm, record deposits | Yes | Yes |
| Sales: create, edit, record payments, print receipts | Yes | Yes |
| Customers and menu: add and edit | Yes | Yes |
| Convert a reservation into a sale | No | Yes |
| Refunds, voiding a payment or a transaction | No | Yes |
| Expenses, revenue analytics, financial performance, reports | No | Yes |
| Event packages, website content, staff, settings, audit log | No | Yes |
| Delete customers, reservations, menu items | No | Yes |

The dashboard hides what a role cannot use, and the backend refuses it independently on every request, so the rules hold even if someone bypasses the interface.

## How the money figures are defined

- **Gross revenue** is the total of sales transactions dated in the period, after discounts. Voided transactions are excluded. It is what was sold.
- **Collected** is money actually received in the period, by the date it was received, including deposits on reservations. It is not the same as revenue: a sale can be made today and paid next week.
- **Outstanding** is the unpaid balance on sales transactions.
- **Refunds** are money returned to customers. A refund does not change a sale's total; it is recorded as its own entry.
- **Estimated net profit** is gross revenue − refunds − recorded expenses. It is an estimate for management, not an accounting or tax figure.

Every figure on the dashboard and in reports is calculated from the recorded transactions, payments and expenses. With no records, they show zero.

Rules the backend enforces:

- A sale's subtotal, discount, total, amount paid, balance and payment status are calculated from its line items and payment entries. They cannot be typed in.
- Sales, line items and payments change only through database functions (`save_sale`, `record_payment`, `record_refund`, `void_payment`, `void_sale`) that validate every entry. A payment cannot exceed the balance due.
- A deposit is a payment recorded on a reservation. Converting the reservation creates one sale and moves the existing deposit onto it. Nothing is copied, so no amount is counted twice, and a reservation can be converted only once.
- Nothing financial is deleted. Mistakes are voided with a reason and stay on record.
- Changes to records are written to the audit log with who made them and when.
- Business dates and reports use Philippine time (Asia/Manila). Weeks run Monday to Sunday. Amounts are in pesos, calculated in whole centavos.

The printed receipt is an acknowledgement of payment. It is not a BIR-registered official receipt or sales invoice.

## Before going live

- **Logo.** The Bayfront-Oasis badge is built in (`public/images/brand/`; the original file is in `design/brand/`). It appears in the website header and footer, the sign-in page, the dashboard, receipts and the browser tab. The "Bayfront-Oasis" lettering (`wordmark.png`, and `wordmark-light.png` for dark photographs) is the name on the home page. A logo uploaded in **Settings** replaces it everywhere.
- **Photographs.** The pictures in `public/images/stock` are licensed stock placeholders (see the README there), not photographs of the venue. Replace them in **Website**; the **Launch checklist** there lists what is still a placeholder.
- **Content.** Packages, prices, menu items, contact details, opening hours and testimonials start empty on purpose. Enter the real ones in the dashboard; the website shows a section only when it has content.
- **Sample data.** Remove it in **Settings** before real use.
- **Backups.** The Neon Free plan keeps about 6 hours of history. Arrange longer retention or regular backups.

## Tests

```
npm test            # unit tests and database rules
npm run test:browser  # the reservation form and keyboard focus, in a real browser (needs Edge or Chrome)
npm run typecheck
npm run build       # also makes the resized pictures and one HTML file per public page
npm run images      # only remakes the resized pictures, after a photograph in public/images is replaced
npm run preview:vercel  # serves dist/ with the rules in vercel.json, to check addresses and 404s
```

The browser tests start the site on this computer with a made-up backend address and answer its
requests themselves. They never reach a real database and never send a reservation.

### What the build writes

- **Pictures.** `scripts/build-images.mjs` makes smaller WebP copies of every picture in
  `public/images/{venue,stock,brand}` into `public/images/r/`, named with a fingerprint of the
  original, and lists them in `src/lib/image-manifest.json`. Because a changed picture gets a new
  name, `vercel.json` lets browsers keep the copies for a year.
- **Pages.** `scripts/prerender.ts` reads the published page copy, events and gallery from the
  database named by `VITE_NEON_URL` and writes one `index.html` per public page, each with its own
  title, description, canonical address and link-preview picture, plus `404.html` and `sitemap.xml`.
  **An event added or renamed in the dashboard gets its own served page at the next deploy.** Until
  then visitors still see it correctly, but its address answers "not found" to search engines and
  link previews. Redeploy (Vercel → Deployments → Redeploy) after adding or renaming an event.
- **Addresses.** `vercel.json` no longer sends every address to the app. Only the dashboard, the
  time clock and three old policy addresses are, so anything else that is not a page gets a real 404.
  A new dashboard route must be added there too; `tests/hosting.test.mjs` fails if one is missing.

- `src/lib/*.test.ts` covers peso arithmetic and Philippine date handling.
- `archive/supabase/tests/database.test.mjs` applies the database migrations to an in-memory Postgres and tests access rules, totals and rounding, payments, refunds, voids, deposits, conversion, reservation requests, reports, the audit trail and sample data.
- `neon/tests/booking-safety.test.mjs` tests event clashes, whole-venue events, editing reservations and website request limits.

The tests do not cover Neon's own services (Auth, the Data API, Object Storage). Check those by hand on the `dev` branch.

## Where things are

```
src/
  pages/site/          public website pages
  pages/admin/         dashboard pages
  components/site/     website layout and sections
  components/admin/    dashboard layout and shared controls
  components/ui/       buttons, inputs, dialogs, tables
  components/charts/   chart components
  features/            data access and components per area (sales, bookings, customers, ...)
  lib/                 money, dates, export, backend client (db.ts)
  types/domain.ts      shapes of the stored records
neon/                  Neon setup guide, migrations and tests
functions/             the "bayfront" Neon Function (stored files)
public/images/stock/   placeholder photographs
archive/supabase/      the base database migrations and their tests, still used by Neon
backend/               the retired Google Sheets backend, not used
archive/sheets-frontend/  its website client, not used
```
