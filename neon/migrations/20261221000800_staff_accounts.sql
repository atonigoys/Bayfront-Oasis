-- Bayfront Oasis · Neon · staff accounts without a server
--
-- Sign-ins live in Neon Auth (Managed Better Auth), in the neon_auth schema.
-- Administrators create staff sign-ins and reset staff passwords through these
-- functions, called over the Data API. The browser hashes the password with
-- Better Auth's own scheme (scrypt, "salt:key" in hex) before sending it, so the
-- plain password never leaves the administrator's browser.

-- What the signed-in caller may do. Used by the "bayfront" Neon Function to
-- authorize file storage requests (it forwards the caller's own token).
create or replace function public.my_access()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'user_id', (select auth.uid()),
    'is_staff', private.is_staff(),
    'is_admin', private.is_admin()
  )
$$;

-- One-time: makes the signed-in Neon Auth user the owner (first administrator).
create or replace function public.claim_ownership(p_full_name text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_email text;
begin
  if v_uid is null then
    raise exception 'Sign in first.' using errcode = '42501';
  end if;
  select u.email into v_email from neon_auth."user" u where u.id = v_uid;
  if v_email is null then
    raise exception 'Your sign-in account was not found.' using errcode = '42501';
  end if;
  return public.claim_owner(v_uid, v_email, coalesce(nullif(btrim(p_full_name), ''), v_email));
end
$$;

create or replace function private.check_password_hash(p_hash text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
begin
  if p_hash is null or p_hash !~ '^[0-9a-f]{32}:[0-9a-f]{128}$' then
    raise exception 'The password could not be prepared. Reload the page and try again.' using errcode = '22023';
  end if;
  return p_hash;
end
$$;

-- Administrators: creates a Neon Auth sign-in and its staff profile.
create or replace function public.admin_create_staff_account(
  p_email text,
  p_full_name text,
  p_role public.user_role,
  p_password_hash text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_name text := left(btrim(coalesce(p_full_name, '')), 160);
  v_hash text := private.check_password_hash(p_password_hash);
  v_id uuid;
begin
  if not private.is_admin() then
    raise exception 'Only an administrator can manage staff accounts.' using errcode = '42501';
  end if;
  if v_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' or length(v_email) > 254 then
    raise exception 'Enter a valid email address.' using errcode = '22023';
  end if;
  if v_name = '' then
    raise exception 'Enter the staff member''s full name.' using errcode = '22023';
  end if;
  if p_role is null then
    raise exception 'Choose a role.' using errcode = '22023';
  end if;
  if exists (select 1 from neon_auth."user" u where lower(u.email) = v_email) then
    raise exception 'An account with this email address already exists.' using errcode = '23505';
  end if;

  insert into neon_auth."user" (name, email, "emailVerified", "createdAt", "updatedAt", role, banned)
  values (v_name, v_email, true, now(), now(), 'user', false)
  returning id into v_id;

  insert into neon_auth.account ("accountId", "providerId", "userId", password, "createdAt", "updatedAt")
  values (v_id::text, 'credential', v_id, v_hash, now(), now());

  insert into public.profiles (id, email, full_name, role, is_active)
  values (v_id, v_email, v_name, p_role, true);

  return v_id;
end
$$;

-- Administrators: sets a new password for a staff member and signs them out everywhere.
create or replace function public.admin_set_staff_password(p_user_id uuid, p_password_hash text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_hash text := private.check_password_hash(p_password_hash);
  v_name text;
  v_actor uuid := private.actor_id();
begin
  if not private.is_admin() then
    raise exception 'Only an administrator can manage staff accounts.' using errcode = '42501';
  end if;
  select p.full_name into v_name from public.profiles p where p.id = p_user_id;
  if not found then
    raise exception 'Staff member not found.' using errcode = 'P0002';
  end if;

  update neon_auth.account a
     set password = v_hash, "updatedAt" = now()
   where a."userId" = p_user_id and a."providerId" = 'credential';
  if not found then
    insert into neon_auth.account ("accountId", "providerId", "userId", password, "createdAt", "updatedAt")
    values (p_user_id::text, 'credential', p_user_id, v_hash, now(), now());
  end if;

  -- Whoever was signed in as this person is signed out.
  delete from neon_auth.session s where s."userId" = p_user_id;

  insert into public.audit_logs (actor_id, actor_name, action, table_name, record_id, record_label, changed_fields)
  values (
    v_actor,
    (select p.full_name from public.profiles p where p.id = v_actor),
    'update', 'profiles', p_user_id::text, v_name, array['password']
  );
  return true;
end
$$;

revoke all on function public.my_access() from public, anon;
revoke all on function public.claim_ownership(text) from public, anon;
revoke all on function public.admin_create_staff_account(text, text, public.user_role, text) from public, anon;
revoke all on function public.admin_set_staff_password(uuid, text) from public, anon;
revoke all on function private.check_password_hash(text) from public, anon;

grant execute on function public.my_access() to bayfront_user;
grant execute on function public.claim_ownership(text) to bayfront_user;
grant execute on function public.admin_create_staff_account(text, text, public.user_role, text) to bayfront_user;
grant execute on function public.admin_set_staff_password(uuid, text) to bayfront_user;
grant execute on function private.check_password_hash(text) to bayfront_user;
