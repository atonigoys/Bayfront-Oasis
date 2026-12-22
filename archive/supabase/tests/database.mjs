// Builds the Bayfront Oasis database in an in-memory Postgres (PGlite) so the
// migrations and their business rules can be tested without a Supabase project.
//
// Supabase provides a few things a bare Postgres does not: the anon /
// authenticated / service_role roles, the auth schema (users, auth.uid()) and
// the storage schema. `SUPABASE_SHIM` recreates just enough of them for the
// migrations to apply and for row level security to be exercised.

import { PGlite } from "@electric-sql/pglite";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
export const migrationsDir = join(here, "..", "migrations");

export const SUPABASE_SHIM = /* sql */ `
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin bypassrls;

  create schema auth;
  create table auth.users (
    id uuid primary key default gen_random_uuid(),
    email text unique,
    created_at timestamptz not null default now()
  );
  create function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
  $$;
  create function auth.role() returns text language sql stable as $$
    select coalesce(nullif(current_setting('request.jwt.claim.role', true), ''), current_user::text)
  $$;
  grant usage on schema auth to anon, authenticated, service_role;
  grant execute on function auth.uid() to anon, authenticated, service_role;
  grant execute on function auth.role() to anon, authenticated, service_role;

  create schema storage;
  create table storage.buckets (
    id text primary key,
    name text not null,
    public boolean not null default false,
    file_size_limit bigint,
    allowed_mime_types text[]
  );
  create table storage.objects (
    id uuid primary key default gen_random_uuid(),
    bucket_id text references storage.buckets (id),
    name text,
    owner uuid,
    created_at timestamptz not null default now()
  );
  alter table storage.objects enable row level security;
  grant usage on schema storage to anon, authenticated, service_role;
  grant all on storage.objects to authenticated, service_role;
`;

export function migrationFiles() {
  return readdirSync(migrationsDir)
    .filter((name) => name.endsWith(".sql"))
    .sort();
}

/** A fresh database with every migration applied. */
export async function createDatabase() {
  const db = new PGlite();
  await db.exec(SUPABASE_SHIM);
  for (const file of migrationFiles()) {
    try {
      await db.exec(readFileSync(join(migrationsDir, file), "utf8"));
    } catch (error) {
      throw new Error(`${file}: ${error.message}${error.position ? ` (at character ${error.position})` : ""}`, {
        cause: error,
      });
    }
  }
  return db;
}

/**
 * Runs `work` the way the API would for one caller: as the `authenticated`
 * role with that user's id in the JWT claims, or as `anon` when userId is null.
 */
export async function as(db, userId, work) {
  await db.exec(`
    select set_config('request.jwt.claim.sub', '${userId ?? ""}', false);
    set role ${userId ? "authenticated" : "anon"};
  `);
  try {
    return await work();
  } finally {
    await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`);
  }
}

/** Creates a sign-in and its staff profile, bypassing the Edge Functions. */
export async function createStaff(db, { email, fullName, role = "staff", active = true }) {
  const { rows } = await db.query(`insert into auth.users (email) values ($1) returning id`, [email]);
  const id = rows[0].id;
  await db.query(
    `insert into public.profiles (id, email, full_name, role, is_active) values ($1, $2, $3, $4, $5)`,
    [id, email, fullName, role, active],
  );
  return id;
}

/** Resolves with the error a query throws, or fails if it succeeds. */
export async function failure(promise) {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error("Expected the statement to be rejected, but it succeeded.");
}
