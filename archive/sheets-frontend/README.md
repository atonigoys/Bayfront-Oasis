# Bayfront Oasis

The website and business management platform for Bayfront-Oasis Events Place & Resto Bar.

- **Public website** at `/`: home, about, events and celebrations, dining menu, gallery, contact, online reservation requests and a reservation status lookup.
- **Dashboard** at `/admin`: reservations, sales transactions, customers, menu, event packages, expenses, revenue analytics, financial performance, reports (PDF, Excel, print), website content, staff, audit log and settings.

Built with React, TypeScript, Tailwind CSS, Radix UI components in the shadcn/ui style, Lucide icons and Recharts. The records live in a **Google Sheet**, behind a Google Apps Script web app that enforces the business rules and permissions (see [backend/README.md](backend/README.md)).

## Run it on your computer

You need Node.js 22 or newer.

```
npm install
npm run dev
```

Then open http://localhost:5173. In development the same backend code runs inside the development server and keeps its records in `.data/db.json`, so everything works without a Google account. Delete the `.data` folder to start again from empty.

This computer has no system-wide Node.js, so a portable copy sits in `.tools/` (it is not part of the repository). `run.cmd` uses it for you:

```
run                 starts the development server
run build           builds the site into dist\
run test            runs the tests
run backend:build   writes backend\dist\Code.gs for Apps Script
```

On first use, open `/admin`: it asks you to create the owner account.

## Put it online (once)

1. **Connect the Google Sheet.** Follow [backend/README.md](backend/README.md): create the sheet, paste in `backend/dist/Code.gs`, run `setup`, deploy it as a web app and copy its `/exec` URL.
2. **Tell the website where the backend is.** Set `VITE_API_URL` to that URL: copy `.env.example` to `.env.local` for a local build, or set it in the hosting provider's environment settings (on Vercel: Project → Settings → Environment Variables). `vercel.json` already routes every page to the app.
3. **Build and deploy the website:** `npm run build` produces `dist/`.
4. **Create the owner account.** Open `/admin`. The first visit shows a one-time form that creates the first administrator. After that, add staff from **Staff** in the dashboard.

A build made without `VITE_API_URL` still shows the public website with its default text and placeholder photographs; online reservations then say they are not connected yet, and `/admin` explains how to connect the backend.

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

The dashboard hides what a role cannot use, and the backend refuses it independently on every request, so the rules hold even if someone bypasses the interface. Nobody except the sheet's owner needs access to the Google Sheet itself.

## How the money figures are defined

- **Gross revenue** is the total of sales transactions dated in the period, after discounts. Voided transactions are excluded. It is what was sold.
- **Collected** is money actually received in the period, by the date it was received, including deposits on reservations. It is not the same as revenue: a sale can be made today and paid next week.
- **Outstanding** is the unpaid balance on sales transactions.
- **Refunds** are money returned to customers. A refund does not change a sale's total; it is recorded as its own entry.
- **Estimated net profit** is gross revenue − refunds − recorded expenses. It is an estimate for management, not an accounting or tax figure.

Every figure on the dashboard and in reports is calculated from the recorded transactions, payments and expenses. With no records, they show zero.

Rules the backend enforces:

- A sale's subtotal, discount, total, amount paid, balance and payment status are calculated from its line items and payment entries. They cannot be typed in.
- Sales, line items and payments change only through backend actions (`save_sale`, `record_payment`, `record_refund`, `void_payment`, `void_sale`) that validate every entry. A payment cannot exceed the balance due.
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
- **Google Sheets limits.** Read "Limits to know about" in [backend/README.md](backend/README.md): requests take a second or more, and the sheet must not be edited by hand.

## Tests

```
npm test            # unit tests, backend rules, and code-against-schema checks
npm run typecheck
npm run build
```

- `src/lib/*.test.ts` covers peso arithmetic and Philippine date handling.
- `backend/tests/backend.test.mjs` runs the real backend code against an in-memory store and tests accounts and sign-in, totals and rounding, payments, refunds, voids, deposits, conversion, reservation requests, access rules for visitors, staff and administrators, the audit trail, reports reconciling with the records, uploads, and sample data.
- `backend/tests/contract.test.mjs` reads the application code and checks that every table, column and backend action it names exists, and that every column it writes is one its role may write.

The tests cannot exercise Google's own services (Sheets, Drive, the web app). Check the first real setup by hand, as described in [backend/README.md](backend/README.md).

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
backend/
  src/                 the backend: tables, rules, reports, accounts, Sheets storage
  local/               runs the backend on this computer for development and tests
  tests/               backend and contract tests
  build.mjs            builds dist/Code.gs for Apps Script
public/images/stock/   placeholder photographs
archive/supabase/      an earlier PostgreSQL version of the backend, kept for reference only
```
