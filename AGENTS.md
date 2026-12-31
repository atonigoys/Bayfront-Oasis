# Bayfront Oasis: project summary for AI assistants

Read this first, then `README.md` and `neon/README.md`. Written December 27, 2026. If this file and the code disagree, trust the code.

## What it is

Website and management dashboard for **Bayfront-Oasis Events Place & Resto Bar** in Cataingan, Masbate, Philippines. It is live and is being prepared for handover to the client.

- Live site: https://bayfront-oasis.vercel.app
- Repository: https://github.com/atonigoys/Bayfront-Oasis (branch `main`)
- **Every push to `main` publishes to the live site through Vercel.**

## Technology

- React 19, TypeScript, Vite, React Router, Tailwind CSS 4, Radix UI
- TanStack Query, React Hook Form, Zod, Recharts
- jsPDF and write-excel-file for exports
- Neon: Postgres, Auth, Data API (PostgREST), Object Storage, and one Neon Function for files
- Vitest, with PGlite (in-memory Postgres) for database tests

There is no separate API server. The browser calls Neon through `src/lib/db.ts`, and **Postgres enforces permissions and business rules**.

## Main areas

| Address | Purpose |
|---|---|
| `/` | Public site: about, events, dining, gallery, contact with Google map, `/reserve`, `/reservation` (status lookup) |
| `/admin` | Dashboard |
| `/time-clock` | Staff time in and time out with a 4-digit PIN, on the laptop |

Dashboard menu. Keep every item, name and group:

- **Main:** Overview, Reservations, Sales, Customers, Menu, Event packages
- **Finance:** Revenue analytics, Financial performance, Expenses, Reports
- **Administration:** Website, Staff, Staff hours, Audit log, Settings

## Where things are

```
src/App.tsx            all routes
src/pages/site/        public pages
src/pages/admin/       dashboard pages
src/pages/TimeClockPage.tsx
src/features/          data access and components for each area
src/components/        ui, admin, site and charts components
src/lib/               db, money, dates, theme, maps, exports, constants
src/types/domain.ts    record types
src/index.css          colours, theme and shared styles
archive/supabase/migrations/   base database; STILL USED, do not delete
neon/migrations/       later database changes
neon/tests/            database tests
functions/bayfront.ts  file uploads and downloads
backend/, archive/sheets-frontend/   retired Google Sheets version; do not use or extend
```

## Accounts and permissions

- **Administrator:** everything.
- **Staff:** reservations, customers, menu and prices, sales and payments. Event packages are view only.
- **Time clock account:** can only open `/time-clock`.
- Admin only: refunds, voids, deletes, converting a reservation to a sale, finance and administration.
- People sign in with usernames, stored in Neon Auth as `<username>@bayfront-oasis.local` (`src/lib/usernames.ts`).

Hiding a button is not security. Permission changes must also be made in the database.

## Business rules to preserve

- Events with 100 or more guests take the whole venue. Smaller groups can book tables.
- Website reservation times are 10:00 AM to 9:00 PM daily, in 30-minute steps.
- Business dates use Philippine time (`Asia/Manila`). Money is in pesos, calculated in whole centavos.
- Sale totals, balances and payment status are calculated by the database, never typed in.
- Sales and payments change only through database functions such as `save_sale`, `record_payment`, `record_refund`, `void_payment` and `void_sale`.
- A reservation converts to a sale once. Its deposits move to that sale and are not copied.
- Real financial mistakes are voided with a reason, not deleted.
- Record changes go to the audit log.
- Time corrections need a reason. Simple 4-digit PINs are allowed.
- The 2-week cut-off exists but stays off until the client is ready.
- Payroll is not built. Payroll can only be entered manually as an expense.

## Design rules

- Improve the design without removing or renaming features.
- Palette: Deep Espresso `#24150D`, Dark Chocolate `#382316`, Champagne Gold `#C6A15B`, Warm Ivory `#F7F5F0`, White `#FFFFFF`, Charcoal `#292521`.
- Dashboard styles are scoped with `data-app="admin"`; do not let them change the public site.
- Light and dark mode are for the dashboard only. Text must be readable in both. Receipts and printed reports stay white.
- Pages must work on phones, tablets, laptops and desktops, and be usable by keyboard.
- Never show invented data, reviews or statistics.

## Environments

| | Neon branch | Used by |
|---|---|---|
| Live | `production` | Vercel |
| Testing | `dev` | `.env.local` on this computer |

The settings are `VITE_NEON_URL` and `VITE_NEON_FUNCTION_URL`. Variables already set in the terminal override `.env.local`.

## Commands

Node.js is not installed system-wide on this Windows PC. Use `run.cmd`, which uses the portable copy in `.tools/`. In PowerShell:

```
.\run.cmd              start at http://localhost:5173
.\run.cmd test         run the tests
.\run.cmd typecheck    check TypeScript
.\run.cmd build        build the site
```

## Rules for making changes

1. Read the related code first. Make small changes and follow the existing patterns.
2. Work on a new branch, not directly on `main`.
3. Run the tests, typecheck and build. Report the real results.
4. **Ask the owner before pushing to `main`, changing the production database or deleting data.**
5. Do not edit migrations that have already been run. Add a new file in `neon/migrations/` and a test in `neon/tests/`. Run it on `dev` before `production`, then refresh the Data API schema cache in Neon.
6. Never put passwords, PINs, connection strings or tokens in code, chat or Git. Anything named `VITE_*` is visible to website visitors.
7. Do not commit `.env.local`, `.tools/` or `start-website.cmd`.
8. Do not add dependencies unless they are needed.

## Still to do

- Investigate unexpected returns to the dashboard sign-in page. The cause is not confirmed. Start with `src/features/auth/AuthProvider.tsx` and `src/lib/db.ts`.
- Remove remaining test records before handover.
- Add the client's confirmed phone, opening hours and Facebook page, plus the real menu, packages and photos.
- Replace the sample staff names and PINs, and add a second administrator.
- Decide on payroll and whether staff may edit event packages.
- Hand over GitHub, Neon and Vercel to the client. Agree on backups; the Neon Free plan keeps about 6 hours of history.

The owner, Francis, prefers simple, numbered steps in plain English.
