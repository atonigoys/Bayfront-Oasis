-- Bayfront Oasis · Neon · prelude (run before archive/supabase/migrations 01–06)
--
-- Order for a new branch (see neon/README.md):
--   1. Enable Neon Auth (Managed Better Auth) and the Data API on the branch,
--      WITHOUT the default "grant public schema access" option. That creates the
--      roles `authenticated` and `anonymous` and the auth schema (auth.uid(),
--      auth.user_id()) from the pg_session_jwt extension.
--   2. Run this file.
--   3. Run archive/supabase/migrations 01 to 05, and 06 without its final
--      "File storage" section (Neon has no storage schema; files live in Neon
--      Object Storage behind the "bayfront" function).
--   4. Run neon/migrations/20261221000800_staff_accounts.sql.
--
-- The archived migrations were written for Supabase, whose visitor role is
-- `anon`. Neon's is `anonymous`; it inherits everything granted to `anon`,
-- and row level security policies written "to anon" apply to it as a member.

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    create role anon nologin;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then
    create role service_role nologin bypassrls;
  end if;
  -- The migrations grant to `bayfront_user`'s members through `authenticated` directly.
  if not exists (select 1 from pg_roles where rolname = 'bayfront_user') then
    create role bayfront_user nologin;
  end if;
end
$$;

grant anon to anonymous;
grant bayfront_user to authenticated;

-- Profiles reference the Neon Auth user, not Supabase's auth.users.
-- 01_foundation.sql declares `references auth.users (id)`; give it a target to
-- reference, then repoint it after 01 runs (see step 3a in neon/README.md):
--   alter table public.profiles drop constraint profiles_id_fkey;
--   alter table public.profiles add constraint profiles_id_fkey
--     foreign key (id) references neon_auth."user" (id) on delete cascade;
create table if not exists auth.users (id uuid primary key);
