// Builds the database as it is on Neon: the archived migrations plus the ones in neon/migrations.
import { readFileSync } from "node:fs";
import { as, createDatabase, createStaff } from "../../archive/supabase/tests/database.mjs";

const read = (name) => readFileSync(new URL("../migrations/" + name, import.meta.url), "utf8");
export const timeClockMigration = read("20261228001000_time_clock.sql");
const simplePins = read("20261228001100_simple_pins.sql");
const bookingSafety = read("20261226000900_booking_safety.sql");
const backendAudit = read("20261230001200_backend_audit.sql");
const emailDomainCheck = read("20270102001500_email_domain_check.sql");

// The parts of Neon Auth that the staff account functions write to.
const NEON_AUTH_STUB = `
  create role bayfront_user nologin;
  grant bayfront_user to authenticated;
  create schema neon_auth;
  create table neon_auth."user" (id uuid primary key default gen_random_uuid(), name text, email text unique, "emailVerified" boolean, "createdAt" timestamptz, "updatedAt" timestamptz, role text, banned boolean);
  create table neon_auth.account (id uuid primary key default gen_random_uuid(), "accountId" text, "providerId" text, "userId" uuid, password text, "createdAt" timestamptz, "updatedAt" timestamptz);
  create table neon_auth.session (id uuid primary key default gen_random_uuid(), "userId" uuid);
  -- Profiles point at Neon Auth's users on Neon.
  alter table public.profiles drop constraint profiles_id_fkey;
`;

export const HASH = "0".repeat(32) + ":" + "0".repeat(128);

export async function createNeonDatabase() {
  const db = await createDatabase();
  await db.exec(NEON_AUTH_STUB);
  await db.exec(read("20261221000800_staff_accounts.sql"));
  await db.exec(bookingSafety);
  await db.exec(bookingSafety); // safe to run twice
  await db.exec(timeClockMigration);
  await db.exec(timeClockMigration); // safe to run twice
  await db.exec(simplePins);
  await db.exec(simplePins);
  await db.exec(backendAudit);
  await db.exec(backendAudit);
  await db.exec(emailDomainCheck);
  await db.exec(emailDomainCheck); // safe to run twice
  const admin = await createStaff(db, { email: "admin@x.test", fullName: "Admin", role: "admin" });
  const staff = await createStaff(db, { email: "staff@x.test", fullName: "Staff" });
  const tablet = await as(db, admin, async () => (await db.query("select public.admin_create_time_clock_account('tablet@x.test', 'Tablet', $1) as id", [HASH])).rows[0].id);
  return { db, admin, staff, tablet };
}

export { as };
