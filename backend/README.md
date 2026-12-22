# Backend: Google Sheets and Apps Script

The website keeps its records in one Google Sheet. A small Google Apps Script
web app sits in front of the sheet. It checks every request, applies the
business rules (totals, payments, deposits, permissions, audit trail) and only
then reads or writes the sheet. The browser never touches the sheet directly.

```
browser  ──POST──▶  Apps Script web app (/exec)  ──▶  Google Sheet (one tab per table)
                                                 └─▶  Google Drive folder (photos, expense receipts)
```

The same code runs on your computer during development (`npm run dev`), with
the records kept in `.data/db.json` instead of a sheet, so the site can be
built and tested without a Google account.

## Set it up (about 15 minutes, once)

You need a Google account that will own the data. A Google Workspace account
of the business is better than a personal one, so the records do not depend on
one person's account.

1. **Build the script.** On the computer with the project:
   ```
   npm run backend:build
   ```
   This writes `backend/dist/Code.gs` (the whole backend in one file) and
   `backend/dist/appsscript.json`.

2. **Create the sheet.** In Google Drive: **New → Google Sheets**. Name it, for
   example, "Bayfront Oasis records".

3. **Add the script.** In the sheet: **Extensions → Apps Script**.
   - Replace everything in `Code.gs` with the contents of `backend/dist/Code.gs`.
   - **Project Settings** (gear icon) → tick **Show "appsscript.json" manifest file in editor**.
     Open `appsscript.json` and replace it with `backend/dist/appsscript.json`:
     ```json
     {
       "timeZone": "Asia/Manila",
       "dependencies": {},
       "exceptionLogging": "STACKDRIVER",
       "runtimeVersion": "V8",
       "webapp": { "executeAs": "USER_DEPLOYING", "access": "ANYONE_ANONYMOUS" }
     }
     ```
   - Save.

4. **Run `setup` once.** Choose `setup` in the function list at the top and click
   **Run**. Google asks you to authorise the script to use your Sheets and Drive.
   When it finishes, the sheet has one tab per table, the starting website
   text and the six event types, and Drive has a folder "Bayfront Oasis files".
   `setup` is safe to run again; it never deletes records.

5. **Deploy the web app.** **Deploy → New deployment → Select type: Web app**.
   - Execute as: **Me**
   - Who has access: **Anyone**

   Click **Deploy** and copy the **Web app URL** (it ends in `/exec`).
   "Anyone" lets the public website send reservation requests. It does not
   open the sheet: the script decides what each visitor, staff member and
   administrator may see and do.

6. **Point the website at it.** Set `VITE_API_URL` to the `/exec` URL: in
   `.env.local` for a local build, or in the hosting provider's environment
   settings (for example Vercel → Project → Settings → Environment Variables).
   Then build and deploy the website again (`npm run build`).

7. **Create the owner account.** Open `/admin` on the website. The first visit
   shows a one-time form for the first administrator. Add staff afterwards
   from **Staff** in the dashboard.

To check the web app on its own, open the `/exec` URL in a browser. It answers
with `{"ok":true,"data":{"service":"Bayfront Oasis API",…}}`.

## Updating the backend later

After changing anything in `backend/src`:

1. `npm run backend:build`
2. Paste the new `backend/dist/Code.gs` over the old one in the Apps Script editor and save.
3. **Deploy → Manage deployments → (pencil) Edit → Version: New version → Deploy.**
   Editing the existing deployment keeps the same `/exec` URL, so the website needs no change.
4. If the update added tables or columns, run `setup` once more. It adds what is missing.

Saving the code alone does not change what the live web app runs; step 3 does.

## Rules for the sheet itself

- **Do not edit the tabs by hand.** Totals, balances, payment status,
  reference numbers and the audit log are kept consistent by the script. A
  typed change in the sheet skips those checks. Make every change through the
  dashboard.
- **Do not rename, reorder or delete tabs or header cells.** Row 1 of each tab
  holds the column names the script looks for.
- **Share the sheet with as few people as possible.** Anyone with edit access
  to the sheet or the script can read and change every record, including
  customer contact details and finances, outside the dashboard's roles. Staff
  need dashboard accounts, not access to the sheet.
- The script's Properties (**Project Settings → Script Properties**) hold a
  secret used for passwords (`BAYFRONT_PEPPER`) and the reference-number
  counters. Do not delete or change them: changing the secret makes every
  password stop working.
- **Back up** regularly with **File → Download → Microsoft Excel** (or
  **File → Make a copy**). Google also keeps the sheet's own history under
  **File → Version history**, which is the simplest way to undo a mistake.
- **Restore** into the original sheet, not into a copy: paste the backed-up
  rows back into the same tabs, or restore a version from Version history. A
  copied sheet gets a copy of the script but not its Script Properties, so
  passwords would stop working there unless `BAYFRONT_PEPPER` is copied across
  exactly.

## Files and photos

- Photos uploaded in the dashboard (menu, events, website, gallery) go to
  `Bayfront Oasis files/media` in Drive and are shared as "anyone with the
  link can view", because the public website shows them.
- Expense receipts go to `Bayfront Oasis files/receipts` and are not shared.
  The dashboard downloads them through the script for administrators only.
- Some Google Workspace organisations forbid sharing files outside the
  organisation. Uploaded photos then do not appear on the public website.
  An administrator of the Workspace can allow link sharing for that folder,
  or the business can use a personal Google account for the data.

## Limits to know about

Google Sheets is a simple and free place to keep the records. It is not a
database server, and it has limits:

- **Speed.** Each request takes roughly 1 to 3 seconds, sometimes more,
  because Apps Script starts up and reads the sheet. The dashboard is usable
  but slower than a hosted database.
- **One change at a time.** Writes are queued with a lock so two people never
  overwrite each other; at busy moments a save can wait a few seconds. If the
  lock cannot be had within about 30 seconds, the dashboard shows an error and
  the action can be retried.
- **Size.** A sheet holds up to 10 million cells. Tens of thousands of sales
  fit comfortably. Reports read whole tabs, so they slow down as years of
  records pile up; archive old years into a copy of the sheet if that happens.
- **Google's quotas.** Apps Script limits how many requests can run at the
  same time (about 30 for one account) and how long one request may run
  (6 minutes). That is ample for one venue's staff and its reservation
  requests, but not for heavy public traffic. Google publishes the current
  figures under "Quotas for Google Services" in the Apps Script documentation.
- **Long text.** A single cell holds up to 50,000 characters, so the script
  refuses any value over 49,000 characters with a message.

If the business outgrows these limits, the backend's rules are written so
they can be moved to a hosted database. The earlier PostgreSQL version of the
same rules is kept in `archive/supabase` for that purpose.

## How it is built

| File | What it holds |
|---|---|
| `src/00_core.js` | Errors, money in centavos, Manila dates, validation helpers |
| `src/10_schema.js` | Every table: columns, defaults, links between tables, who may read and write |
| `src/15_db.js` | Loading and saving records, checks on links and unique values, the audit log |
| `src/20_rules.js` | What happens when a record changes: totals, balances, reservation timeline |
| `src/30_business.js` | Sales, payments, refunds, voids, converting a reservation, public reservation requests |
| `src/35_reports.js` | Dashboard figures and reports, computed from the records |
| `src/38_content.js` | Starting website content and the optional sample data |
| `src/40_query.js` | The query language the website uses (filters, sorting, related records) |
| `src/50_auth.js` | Accounts, passwords, sign-in sessions, owner setup and staff accounts |
| `src/55_files.js` | Photo and receipt uploads |
| `src/60_api.js` | Request routing and error replies |
| `src/70_apps_script.js` | The Apps Script entry points and the Sheets and Drive storage |
| `local/` | The same backend on your computer, for `npm run dev` and the tests |
| `build.mjs` | Joins `src/` into `dist/Code.gs` and checks it runs on Apps Script |

Passwords are stored as salted PBKDF2-SHA256 hashes with a secret pepper,
never in plain text, and are never sent back to the browser. Sign-ins last
seven days. Five failed sign-in attempts for one email address lock that
address for fifteen minutes.

The tests in `tests/` run the real backend code against an in-memory store:
`npm test`. They cannot exercise Google's own services, so the first real
setup should be checked by hand: create the owner, add a sale with a payment,
upload a photo, and look at the tabs.
