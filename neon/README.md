# Bayfront on Neon

The website and the admin dashboard run on one Neon project:

| Part | What it does | Where |
|---|---|---|
| **Postgres** | All data, permissions (grants + row level security) and business rules | `archive/supabase/migrations/` + `neon/migrations/` |
| **Neon Auth** | Staff sign-in (email + password). Visitors get an anonymous token | Neon Console → Auth |
| **Data API** | The browser reads and writes tables and calls functions over HTTPS | Neon Console → Data API |
| **Object storage** | Buckets `media` (public pictures) and `receipts` (private) | Neon Console → Storage |
| **Neon Function `bayfront`** | Uploads, downloads and removes files after checking who is asking | `functions/bayfront.ts` |

The browser never holds a database password or storage key. It only holds the
signed-in person's short-lived token, and the database decides what that person may do.

## Environment variables (`.env.local`)

```
VITE_NEON_URL=https://<endpoint>.<region>.aws.neon.tech/<database>
VITE_NEON_FUNCTION_URL=https://<branch>-bayfront.compute.<region>.aws.neon.tech
```

`VITE_NEON_URL` is the Neon Auth / Data API base shown in the Console (without `/auth` or `/rest/v1`).
Both values are public addresses, not secrets.

## Setting up a branch

1. **Enable Neon Auth** on the branch. Turn off the *organization* plugin.
2. **Run `neon/migrations/20261221000000_neon_prelude.sql`** (creates the roles the migrations expect).
3. **Run the migrations** in `archive/supabase/migrations/` in order, 0100 to 0500, then 0600 **without its storage section**
   (Neon has no `storage` schema; files go through the function instead).
4. **Point the profiles foreign key at Neon Auth's users** and remove the temporary `auth.users` table and the
   temporary `auth.uid()` function (the prelude explains this). Neon's Data API brings its own `auth.uid()`.
5. **Enable the Data API** (without default grants). Then:
   ```sql
   grant bayfront_user to authenticated;  -- signed-in staff
   grant anon to anonymous;               -- website visitors
   ```
   Recreate the two `profiles` policies `to bayfront_user` if they were dropped in step 4.
6. **Run `neon/migrations/20261221000800_staff_accounts.sql`** (owner claim, staff accounts, password resets).
   Then run `neon/migrations/20261226000900_booking_safety.sql` (one event at a time, whole-venue events,
   website request limits), and `neon/migrations/20261228001000_time_clock.sql` (staff time clock)
   and `neon/migrations/20261228001100_simple_pins.sql` (allows simple PINs), then
   `neon/migrations/20261230001200_backend_audit.sql` (reservation hours, more in the audit log), then
   `neon/migrations/20261230001300_brand_copy.sql` (new website headlines; only replaces wording nobody has edited), then
   `neon/migrations/20270102001500_email_domain_check.sql` (website requests refuse email addresses with a malformed domain, such as `x@y..com`).
7. **Refresh the Data API schema cache** after any schema change (Console → Data API → Refresh).
8. **Create the buckets**: `media` (public read) and `receipts` (private).
9. **Deploy the function**: `npm run function:build`, then deploy `functions/dist/bayfront.zip` as the
   function named `bayfront` (Node runtime, entry `index.mjs`). Neon supplies its storage credentials.
10. Open `/admin`. The first visit shows **Create the owner account**. It works once; after that,
    staff are added from the dashboard (Staff page).

After the owner exists, consider turning off open sign-up in Neon Auth. Staff accounts are created by
the owner inside the database (`admin_create_staff_account`), so they do not need sign-up.

## Branches in this project

- `production` (`br-wandering-sunset-bi9bxsam`): set up 2026-12-22, used by the live website.
  - `VITE_NEON_URL=https://ep-flat-bonus-bit77q7u.c-5.ap-southeast-1.aws.neon.tech/neondb`
  - `VITE_NEON_FUNCTION_URL=https://br-wandering-sunset-bi9bxsam-bayfront.compute.c-5.ap-southeast-1.aws.neon.tech`
- `dev` (`br-tiny-union-bi5jdhm1`): for testing; used by `.env.local`.
  - `VITE_NEON_URL=https://ep-old-night-bihrgn4j.c-5.ap-southeast-1.aws.neon.tech/neondb`
  - `VITE_NEON_FUNCTION_URL=https://br-tiny-union-bi5jdhm1-bayfront.compute.c-5.ap-southeast-1.aws.neon.tech`
