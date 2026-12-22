-- Bayfront Oasis · 01 · Foundation
-- Schemas, enumerated types, staff profiles, access helpers and the audit trail.

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Enumerated types
-- ---------------------------------------------------------------------------
create type public.user_role as enum ('admin', 'staff');
create type public.booking_status as enum ('pending', 'confirmed', 'completed', 'cancelled');
create type public.reservation_type as enum ('dining', 'event');
create type public.booking_source as enum ('website', 'staff', 'phone', 'walk_in');
create type public.sale_category as enum ('restaurant', 'event', 'other');
create type public.discount_type as enum ('none', 'amount', 'percent');
create type public.payment_method as enum ('cash', 'gcash', 'bank_transfer', 'other');
create type public.payment_status as enum ('unpaid', 'partial', 'paid', 'refunded');
create type public.payment_kind as enum ('payment', 'refund');
create type public.product_kind as enum ('food', 'beverage', 'other');
create type public.expense_category as enum (
  'ingredients_supplies', 'utilities', 'payroll', 'maintenance',
  'event_preparation', 'equipment', 'operational', 'miscellaneous'
);
create type public.gallery_category as enum ('waterfront', 'interiors', 'dining', 'events', 'venue');

-- ---------------------------------------------------------------------------
-- Business calendar: every "today" in this system is the date in Manila.
-- ---------------------------------------------------------------------------
create or replace function public.business_today()
returns date
language sql
stable
set search_path = ''
as $$
  select (now() at time zone 'Asia/Manila')::date
$$;

create or replace function private.peso(p_amount numeric)
returns text
language sql
immutable
set search_path = ''
as $$
  select '₱' || to_char(coalesce(p_amount, 0), 'FM999,999,999,990.00')
$$;

create or replace function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end
$$;

-- ---------------------------------------------------------------------------
-- Roles and staff profiles
-- ---------------------------------------------------------------------------
create table public.roles (
  key public.user_role primary key,
  name text not null,
  description text not null default ''
);

insert into public.roles (key, name, description) values
  ('admin', 'Administrator', 'Full business access: finances, staff, website, reports and settings.'),
  ('staff', 'Staff', 'Reservations, sales transactions, customer records and restaurant operations.');

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  full_name text not null default '',
  role public.user_role not null default 'staff' references public.roles (key),
  is_active boolean not null default true,
  last_seen_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index profiles_role_idx on public.profiles (role) where is_active;

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function private.set_updated_at();

-- Access helpers. Security definer so policies can consult profiles without recursion.
create or replace function private.is_staff()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.is_active
  )
$$;

create or replace function private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.is_active and p.role = 'admin'
  )
$$;

-- The signed-in staff member, or null for visitors and background jobs.
create or replace function private.actor_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select p.id from public.profiles p where p.id = (select auth.uid())
$$;

grant execute on function private.is_staff() to anon, authenticated, service_role;
grant execute on function private.is_admin() to anon, authenticated, service_role;
grant execute on function private.actor_id() to anon, authenticated, service_role;

-- Only administrators change roles or access, and one active administrator must always remain.
create or replace function private.guard_profile_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.role = 'admin' and old.is_active and (new.role <> 'admin' or not new.is_active) then
    if not exists (
      select 1 from public.profiles p
      where p.id <> old.id and p.role = 'admin' and p.is_active
    ) then
      raise exception 'At least one active administrator is required.' using errcode = '23514';
    end if;
  end if;

  -- Requests without a signed-in user come from trusted server-side code.
  if (select auth.uid()) is null then
    return new;
  end if;

  if not private.is_admin() then
    if new.role is distinct from old.role
       or new.is_active is distinct from old.is_active
       or new.email is distinct from old.email then
      raise exception 'Only an administrator can change roles or account access.' using errcode = '42501';
    end if;
  end if;

  return new;
end
$$;

create trigger profiles_guard_update
  before update on public.profiles
  for each row execute function private.guard_profile_update();

-- True until the first (owner) account exists. Drives the one-time setup screen.
create or replace function public.setup_required()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select not exists (select 1 from public.profiles)
$$;

-- Creates the owner profile exactly once. Called by the setup-owner Edge Function with the
-- service role. It lives in the public schema only so that function can reach it through
-- the API; no other role may execute it.
create or replace function public.claim_owner(p_user_id uuid, p_email text, p_full_name text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  lock table public.profiles in share row exclusive mode;
  if exists (select 1 from public.profiles) then
    return false;
  end if;
  insert into public.profiles (id, email, full_name, role, is_active)
  values (p_user_id, lower(btrim(p_email)), btrim(p_full_name), 'admin', true);
  return true;
end
$$;

revoke all on function public.claim_owner(uuid, text, text) from public, anon, authenticated;
grant execute on function public.claim_owner(uuid, text, text) to service_role;

-- ---------------------------------------------------------------------------
-- Audit trail
-- ---------------------------------------------------------------------------
create table public.audit_logs (
  id bigint generated always as identity primary key,
  occurred_at timestamptz not null default now(),
  actor_id uuid references public.profiles (id) on delete set null,
  actor_name text,
  action text not null check (action in ('insert', 'update', 'delete')),
  table_name text not null,
  record_id text not null,
  record_label text,
  changed_fields text[],
  old_data jsonb,
  new_data jsonb
);

create index audit_logs_occurred_idx on public.audit_logs (occurred_at desc);
create index audit_logs_record_idx on public.audit_logs (table_name, record_id);
create index audit_logs_actor_idx on public.audit_logs (actor_id);

-- Generic row audit. Updates store only the fields that changed.
create or replace function private.audit_row()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := private.actor_id();
  v_actor_name text;
  v_old jsonb;
  v_new jsonb;
  v_row jsonb;
  v_changed text[];
begin
  if tg_op = 'DELETE' then
    v_row := to_jsonb(old);
    v_old := v_row;
  elsif tg_op = 'INSERT' then
    v_row := to_jsonb(new);
    v_new := v_row;
  else
    v_row := to_jsonb(new);
    select array_agg(n.key order by n.key)
      into v_changed
      from jsonb_each(v_row) as n
     where n.key not in ('updated_at', 'last_seen_at')
       and n.value is distinct from (to_jsonb(old) -> n.key);
    if v_changed is null then
      return new;
    end if;
    select jsonb_object_agg(k, to_jsonb(old) -> k), jsonb_object_agg(k, v_row -> k)
      into v_old, v_new
      from unnest(v_changed) as k;
  end if;

  if v_actor is not null then
    select p.full_name into v_actor_name from public.profiles p where p.id = v_actor;
  end if;

  insert into public.audit_logs (
    actor_id, actor_name, action, table_name, record_id, record_label, changed_fields, old_data, new_data
  ) values (
    v_actor,
    v_actor_name,
    lower(tg_op),
    tg_table_name,
    v_row ->> 'id',
    coalesce(v_row ->> 'reference', v_row ->> 'full_name', v_row ->> 'name', v_row ->> 'title', v_row ->> 'description', v_row ->> 'key'),
    v_changed,
    v_old,
    v_new
  );

  return coalesce(new, old);
end
$$;

create trigger profiles_audit
  after insert or update or delete on public.profiles
  for each row execute function private.audit_row();
