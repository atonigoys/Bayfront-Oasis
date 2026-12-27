-- Bayfront Oasis · Neon · staff time clock
--
-- Staff clock in on a shared tablet by choosing their name and entering a PIN.
-- The tablet signs in with its own account, which can use the time clock and
-- nothing else. PINs are checked here, never on the tablet, and every time is
-- the database's own clock. Administrators read, correct and approve the hours.
--
-- Needs 20261221000800_staff_accounts.sql. Safe to run more than once.
-- Afterwards refresh the Data API schema cache (Console → Data API).

-- ---------------------------------------------------------------------------
-- The tablet's account: a sign-in that is neither staff nor administrator
-- ---------------------------------------------------------------------------
alter table public.profiles add column if not exists is_time_clock boolean not null default false;
alter table public.profiles drop constraint if exists profiles_time_clock_is_not_admin;
alter table public.profiles add constraint profiles_time_clock_is_not_admin check (not (is_time_clock and role = 'admin'));

create or replace function private.is_staff()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.is_active and not p.is_time_clock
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
    where p.id = (select auth.uid()) and p.is_active and p.role = 'admin' and not p.is_time_clock
  )
$$;

create or replace function private.is_time_clock()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.is_active and p.is_time_clock
  )
$$;

create or replace function public.admin_create_time_clock_account(p_email text, p_full_name text, p_password_hash text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  -- Checks that the caller is an administrator.
  v_id := public.admin_create_staff_account(p_email, p_full_name, 'staff', p_password_hash);
  update public.profiles set is_time_clock = true where id = v_id;
  return v_id;
end
$$;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create table if not exists public.staff_members (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 2 and 60),
  job text not null default '' check (char_length(job) <= 40),
  is_active boolean not null default true,
  has_pin boolean not null default false,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Not reachable through the API.
create table if not exists private.staff_pins (
  staff_member_id uuid primary key references public.staff_members (id) on delete cascade,
  salt text not null,
  hash text not null,
  failed integer not null default 0,
  locked_until timestamptz
);

create table if not exists public.staff_shifts (
  id uuid primary key default gen_random_uuid(),
  staff_member_id uuid not null references public.staff_members (id) on delete restrict,
  clock_in timestamptz not null default now(),
  clock_out timestamptz,
  approved_at timestamptz,
  approved_by uuid references public.profiles (id) on delete set null,
  correction_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (clock_out >= clock_in),
  check (approved_at is null or clock_out is not null)
);
create index if not exists staff_shifts_clock_in_idx on public.staff_shifts (clock_in desc);
create index if not exists staff_shifts_member_idx on public.staff_shifts (staff_member_id, clock_in desc);

create table if not exists public.staff_shift_breaks (
  id uuid primary key default gen_random_uuid(),
  shift_id uuid not null references public.staff_shifts (id) on delete cascade,
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  check (ended_at >= started_at)
);
create index if not exists staff_shift_breaks_shift_idx on public.staff_shift_breaks (shift_id);
create unique index if not exists staff_shift_breaks_one_open_idx on public.staff_shift_breaks (shift_id) where ended_at is null;

-- The 2-week cut-offs count from this day. Empty until the business starts them.
create table if not exists public.time_clock_settings (
  id integer primary key default 1 check (id = 1),
  cut_off_start date,
  updated_at timestamptz not null default now()
);
insert into public.time_clock_settings (id) values (1) on conflict (id) do nothing;

-- Placeholder names, to be changed in the dashboard. Without a PIN nobody can clock in as them.
insert into public.staff_members (name, job, sort_order)
select v.name, v.job, v.n
  from (values ('Maria Santos', 'Server', 1), ('Jose Reyes', 'Cook', 2), ('Ana Cruz', 'Cashier', 3),
               ('Paolo Garcia', 'Bartender', 4), ('Liza Mendoza', 'Server', 5), ('Ramon Flores', 'Kitchen helper', 6)) as v (name, job, n)
 where not exists (select 1 from public.staff_members);

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

-- An open shift older than this is a missed clock-out. Keep in step with MISSED_AFTER_HOURS in the website.
create or replace function private.longest_shift()
returns interval
language sql
immutable
set search_path = ''
as $$
  select interval '16 hours'
$$;

create or replace function private.pin_hash(p_salt text, p_pin text)
returns text
language sql
immutable
set search_path = ''
as $$
  select encode(sha256(convert_to(p_salt || ':' || p_pin, 'UTF8')), 'hex')
$$;

create or replace function private.current_shift(p_staff_member_id uuid)
returns public.staff_shifts
language sql
stable
security definer
set search_path = ''
as $$
  select s.* from public.staff_shifts s
   where s.staff_member_id = p_staff_member_id and s.clock_out is null and s.clock_in >= now() - private.longest_shift()
   order by s.clock_in desc
   limit 1
$$;

create or replace function private.shift_status(p_shift_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when p_shift_id is null then 'out'
    when exists (select 1 from public.staff_shift_breaks b where b.shift_id = p_shift_id and b.ended_at is null) then 'break'
    else 'working'
  end
$$;

-- Whole minutes worked so far, without breaks.
create or replace function private.shift_minutes(p_shift_id uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select greatest(0, floor(extract(epoch from
      coalesce(s.clock_out, now()) - s.clock_in
      - coalesce((select sum(coalesce(b.ended_at, now()) - b.started_at) from public.staff_shift_breaks b where b.shift_id = s.id), interval '0')
    ) / 60))::integer
    from public.staff_shifts s where s.id = p_shift_id
$$;

create or replace function private.audit_time_clock(p_action text, p_table text, p_id text, p_label text, p_fields text[], p_old jsonb, p_new jsonb)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.audit_logs (actor_id, actor_name, action, table_name, record_id, record_label, changed_fields, old_data, new_data)
  values (private.actor_id(), (select p.full_name from public.profiles p where p.id = private.actor_id()),
          p_action, p_table, p_id, p_label, p_fields, p_old, p_new)
$$;

create or replace function private.require_time_clock_admin()
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.is_admin() then
    raise exception 'Only an administrator can manage staff hours.' using errcode = '42501';
  end if;
end
$$;

-- Null when the PIN is right, otherwise what to tell the person. It answers instead of raising an
-- error, because an error would also undo the count of wrong tries.
-- Every 5 wrong tries lock the name: 30 seconds, then twice as long each time, up to 15 minutes.
create or replace function private.refuse_pin(p_staff_member_id uuid, p_pin text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pin private.staff_pins%rowtype;
  v_locked integer;
begin
  if not private.is_time_clock() then
    raise exception 'Only the time clock tablet can do this.' using errcode = '42501';
  end if;
  -- One request at a time per person, so tries and clock-ins cannot race each other.
  perform 1 from public.staff_members m where m.id = p_staff_member_id and m.is_active for update;
  if not found then
    raise exception 'That name is no longer on the list. Please start again.' using errcode = 'P0002';
  end if;
  select * into v_pin from private.staff_pins p where p.staff_member_id = p_staff_member_id;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'no_pin');
  end if;
  if v_pin.locked_until > now() then
    return jsonb_build_object('ok', false, 'reason', 'locked', 'locked_seconds', ceil(extract(epoch from v_pin.locked_until - now())));
  end if;
  if private.pin_hash(v_pin.salt, coalesce(p_pin, '')) = v_pin.hash then
    if v_pin.failed > 0 then
      update private.staff_pins set failed = 0, locked_until = null where staff_member_id = p_staff_member_id;
    end if;
    return null;
  end if;

  v_pin.failed := v_pin.failed + 1;
  if v_pin.failed % 5 = 0 then
    v_locked := least(900, 30 * power(2, least(v_pin.failed / 5 - 1, 10)))::integer;
  end if;
  update private.staff_pins
     set failed = v_pin.failed, locked_until = now() + make_interval(secs => v_locked)
   where staff_member_id = p_staff_member_id;
  if v_locked is not null then
    return jsonb_build_object('ok', false, 'reason', 'locked', 'locked_seconds', v_locked);
  end if;
  return jsonb_build_object('ok', false, 'reason', 'wrong_pin', 'tries_left', 5 - v_pin.failed % 5);
end
$$;

-- ---------------------------------------------------------------------------
-- The tablet
-- ---------------------------------------------------------------------------
create or replace function public.time_clock_board()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.is_time_clock() then
    raise exception 'Only the time clock tablet can do this.' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'now', now(),
    'staff', coalesce((
      select jsonb_agg(jsonb_build_object('id', m.id, 'name', m.name, 'job', m.job, 'has_pin', m.has_pin,
                                          'status', private.shift_status((private.current_shift(m.id)).id))
                       order by m.sort_order, m.name)
        from public.staff_members m where m.is_active), '[]'::jsonb)
  );
end
$$;

create or replace function public.time_clock_check(p_staff_member_id uuid, p_pin text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_refusal jsonb := private.refuse_pin(p_staff_member_id, p_pin);
  v_shift public.staff_shifts;
begin
  if v_refusal is not null then
    return v_refusal;
  end if;
  v_shift := private.current_shift(p_staff_member_id);
  return jsonb_build_object(
    'ok', true,
    'status', private.shift_status(v_shift.id),
    'clock_in', v_shift.clock_in,
    'break_started', (select b.started_at from public.staff_shift_breaks b where b.shift_id = v_shift.id and b.ended_at is null),
    'worked_minutes', private.shift_minutes(v_shift.id)
  );
end
$$;

create or replace function public.time_clock_record(p_staff_member_id uuid, p_pin text, p_action text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_refusal jsonb := private.refuse_pin(p_staff_member_id, p_pin);
  v_shift public.staff_shifts;
  v_status text;
begin
  if v_refusal is not null then
    return v_refusal;
  end if;
  v_shift := private.current_shift(p_staff_member_id);
  v_status := private.shift_status(v_shift.id);

  if p_action = 'in' and v_status = 'out' then
    insert into public.staff_shifts (staff_member_id) values (p_staff_member_id) returning * into v_shift;
  elsif p_action = 'break_start' and v_status = 'working' then
    insert into public.staff_shift_breaks (shift_id) values (v_shift.id);
  elsif p_action = 'break_end' and v_status = 'break' then
    update public.staff_shift_breaks set ended_at = now() where shift_id = v_shift.id and ended_at is null;
  elsif p_action = 'out' and v_status = 'working' then
    update public.staff_shifts set clock_out = now(), updated_at = now() where id = v_shift.id;
  else
    raise exception 'Your status has already changed. Please start again.' using errcode = '22023';
  end if;

  return jsonb_build_object('ok', true, 'action', p_action, 'at', now(), 'worked_minutes', private.shift_minutes(v_shift.id));
end
$$;

-- ---------------------------------------------------------------------------
-- Administrators
-- ---------------------------------------------------------------------------

-- Saves the whole list together: [{ id, name, job, is_active, pin }]. An empty id adds a person,
-- an empty pin keeps the current one. A new PIN also clears a lock.
create or replace function public.save_staff_members(p_members jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row jsonb;
  v_n integer := 0;
  v_id uuid;
  v_name text;
  v_pin text;
  v_active boolean;
  v_before public.staff_members;
  v_salt text;
  v_fields text[];
begin
  perform private.require_time_clock_admin();
  if jsonb_typeof(p_members) is distinct from 'array' or jsonb_array_length(p_members) > 100 then
    raise exception 'The staff list could not be read.' using errcode = '22023';
  end if;

  for v_row in select value from jsonb_array_elements(p_members) loop
    v_n := v_n + 1;
    v_id := nullif(v_row ->> 'id', '')::uuid;
    v_name := regexp_replace(btrim(coalesce(v_row ->> 'name', '')), '\s+', ' ', 'g');
    v_pin := nullif(v_row ->> 'pin', '');
    v_active := coalesce((v_row ->> 'is_active')::boolean, true);
    if char_length(v_name) < 2 or char_length(v_name) > 60 then
      raise exception 'Enter a name for staff %.', v_n using errcode = '22023';
    end if;
    if v_pin is not null and v_pin !~ '^[0-9]{4}$' then
      raise exception 'The PIN for % must be 4 digits.', v_name using errcode = '22023';
    end if;
    if v_pin ~ '^(.)\1{3}$' or v_pin in ('1234', '4321') then
      raise exception 'The PIN for % is too easy to guess. Choose another one.', v_name using errcode = '22023';
    end if;

    if v_id is null then
      insert into public.staff_members (name, job, is_active, sort_order)
      values (v_name, left(btrim(coalesce(v_row ->> 'job', '')), 40), v_active, v_n)
      returning id into v_id;
      perform private.audit_time_clock('insert', 'staff_members', v_id::text, v_name, null, null, jsonb_build_object('name', v_name));
    else
      select * into v_before from public.staff_members m where m.id = v_id for update;
      if not found then
        raise exception 'Staff member not found.' using errcode = 'P0002';
      end if;
      if v_before.is_active and not v_active and (private.current_shift(v_id)).id is not null then
        raise exception '% is still clocked in. Clock them out first.', v_name using errcode = '22023';
      end if;
      v_fields := array_remove(array[
        case when v_before.name <> v_name then 'name' end,
        case when v_before.is_active <> v_active then 'on_time_clock' end,
        case when v_pin is not null then 'pin' end], null);
      update public.staff_members
         set name = v_name, job = left(btrim(coalesce(v_row ->> 'job', '')), 40), is_active = v_active, sort_order = v_n, updated_at = now()
       where id = v_id;
      if cardinality(v_fields) > 0 then
        perform private.audit_time_clock('update', 'staff_members', v_id::text, v_name, v_fields,
          jsonb_build_object('name', v_before.name, 'on_time_clock', v_before.is_active),
          jsonb_build_object('name', v_name, 'on_time_clock', v_active));
      end if;
    end if;

    if v_pin is not null then
      v_salt := gen_random_uuid()::text;
      insert into private.staff_pins (staff_member_id, salt, hash) values (v_id, v_salt, private.pin_hash(v_salt, v_pin))
      on conflict (staff_member_id) do update set salt = excluded.salt, hash = excluded.hash, failed = 0, locked_until = null;
      update public.staff_members set has_pin = true where id = v_id;
    end if;
  end loop;

  select min(m.name) into v_name from public.staff_members m where m.is_active group by lower(m.name) having count(*) > 1 limit 1;
  if found then
    raise exception '"%" is used twice. Add a last name or initial.', v_name using errcode = '22023';
  end if;
end
$$;

-- Corrects a shift, or adds a missing one when p_shift_id is null. The result waits for approval again.
create or replace function public.save_shift(p_shift_id uuid, p_staff_member_id uuid, p_clock_in timestamptz, p_clock_out timestamptz, p_reason text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reason text := left(btrim(coalesce(p_reason, '')), 200);
  v_old public.staff_shifts;
  v_member uuid := p_staff_member_id;
  v_name text;
  v_id uuid := p_shift_id;
begin
  perform private.require_time_clock_admin();
  if p_shift_id is not null then
    select s.staff_member_id into v_member from public.staff_shifts s where s.id = p_shift_id;
  end if;
  select m.name into v_name from public.staff_members m where m.id = v_member for update;
  if not found then
    raise exception 'That shift or staff member could not be found. It may have been removed.' using errcode = 'P0002';
  end if;
  if p_clock_in is null or p_clock_out is null then
    raise exception 'Enter both a clock-in and a clock-out time.' using errcode = '22023';
  end if;
  if char_length(v_reason) < 3 then
    raise exception 'Write a short reason, so there is a record of the change.' using errcode = '22023';
  end if;
  if p_clock_out <= p_clock_in then
    raise exception 'The clock-out must be after the clock-in.' using errcode = '22023';
  end if;
  if p_clock_out > now() then
    raise exception 'The clock-out time has not happened yet.' using errcode = '22023';
  end if;
  if p_clock_out - p_clock_in > private.longest_shift() then
    raise exception 'A shift cannot be longer than 16 hours.' using errcode = '22023';
  end if;
  if exists (
    select 1 from public.staff_shifts o
     where o.staff_member_id = v_member and o.id is distinct from p_shift_id and o.clock_in < p_clock_out
       and coalesce(o.clock_out, case when o.clock_in < now() - private.longest_shift() then o.clock_in else now() end) > p_clock_in
  ) then
    raise exception 'These times overlap another shift for %.', v_name using errcode = '22023';
  end if;

  if p_shift_id is null then
    insert into public.staff_shifts (staff_member_id, clock_in, clock_out, correction_reason)
    values (v_member, p_clock_in, p_clock_out, v_reason) returning id into v_id;
    perform private.audit_time_clock('insert', 'staff_shifts', v_id::text, v_name, null, null,
      jsonb_build_object('clock_in', p_clock_in, 'clock_out', p_clock_out, 'correction_reason', v_reason));
    return v_id;
  end if;

  select * into v_old from public.staff_shifts s where s.id = p_shift_id for update;
  if exists (
    select 1 from public.staff_shift_breaks b
     where b.shift_id = p_shift_id and (b.started_at < p_clock_in or coalesce(b.ended_at, b.started_at) > p_clock_out)
  ) then
    raise exception 'These times would leave a recorded break outside the shift.' using errcode = '22023';
  end if;
  update public.staff_shift_breaks set ended_at = p_clock_out where shift_id = p_shift_id and ended_at is null;
  update public.staff_shifts
     set clock_in = p_clock_in, clock_out = p_clock_out, correction_reason = v_reason, approved_at = null, approved_by = null, updated_at = now()
   where id = p_shift_id;
  perform private.audit_time_clock('update', 'staff_shifts', p_shift_id::text, v_name, array['clock_in', 'clock_out', 'correction_reason'],
    jsonb_build_object('clock_in', v_old.clock_in, 'clock_out', v_old.clock_out, 'correction_reason', v_old.correction_reason),
    jsonb_build_object('clock_in', p_clock_in, 'clock_out', p_clock_out, 'correction_reason', v_reason));
  return p_shift_id;
end
$$;

create or replace function public.delete_shift(p_shift_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reason text := left(btrim(coalesce(p_reason, '')), 200);
  v_old public.staff_shifts;
begin
  perform private.require_time_clock_admin();
  if char_length(v_reason) < 3 then
    raise exception 'Write a short reason, so there is a record of the change.' using errcode = '22023';
  end if;
  delete from public.staff_shifts s where s.id = p_shift_id returning * into v_old;
  if not found then
    raise exception 'That shift could not be found. It may have been removed.' using errcode = 'P0002';
  end if;
  perform private.audit_time_clock('delete', 'staff_shifts', p_shift_id::text,
    (select m.name from public.staff_members m where m.id = v_old.staff_member_id), null,
    jsonb_build_object('clock_in', v_old.clock_in, 'clock_out', v_old.clock_out, 'reason_removed', v_reason), null);
end
$$;

-- Approves finished shifts; open and already approved ones are left alone. Returns how many changed.
create or replace function public.approve_shifts(p_shift_ids uuid[])
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  perform private.require_time_clock_admin();
  update public.staff_shifts
     set approved_at = now(), approved_by = private.actor_id(), updated_at = now()
   where id = any (p_shift_ids) and clock_out is not null and approved_at is null;
  get diagnostics v_count = row_count;
  return v_count;
end
$$;

create or replace function public.set_cut_off_start(p_date date)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old date;
begin
  perform private.require_time_clock_admin();
  select s.cut_off_start into v_old from public.time_clock_settings s where s.id = 1 for update;
  if v_old is not distinct from p_date then
    return;
  end if;
  update public.time_clock_settings set cut_off_start = p_date, updated_at = now() where id = 1;
  perform private.audit_time_clock('update', 'time_clock_settings', '1', 'Cut-off start date', array['cut_off_start'],
    jsonb_build_object('cut_off_start', v_old), jsonb_build_object('cut_off_start', p_date));
end
$$;

-- ---------------------------------------------------------------------------
-- Access: administrators read; every change goes through the functions above
-- ---------------------------------------------------------------------------
alter table public.staff_members enable row level security;
alter table public.staff_shifts enable row level security;
alter table public.staff_shift_breaks enable row level security;
alter table public.time_clock_settings enable row level security;

revoke all on public.staff_members, public.staff_shifts, public.staff_shift_breaks, public.time_clock_settings from public, anon, authenticated;
revoke all on private.staff_pins from public, anon, authenticated;
grant select on public.staff_members, public.staff_shifts, public.staff_shift_breaks, public.time_clock_settings to bayfront_user;

drop policy if exists "Administrators read staff members" on public.staff_members;
create policy "Administrators read staff members" on public.staff_members for select to bayfront_user using ((select private.is_admin()));
drop policy if exists "Administrators read shifts" on public.staff_shifts;
create policy "Administrators read shifts" on public.staff_shifts for select to bayfront_user using ((select private.is_admin()));
drop policy if exists "Administrators read breaks" on public.staff_shift_breaks;
create policy "Administrators read breaks" on public.staff_shift_breaks for select to bayfront_user using ((select private.is_admin()));
drop policy if exists "Administrators read time clock settings" on public.time_clock_settings;
create policy "Administrators read time clock settings" on public.time_clock_settings for select to bayfront_user using ((select private.is_admin()));

revoke all on function
  private.is_time_clock(), private.longest_shift(), private.pin_hash(text, text), private.current_shift(uuid), private.shift_status(uuid),
  private.shift_minutes(uuid), private.audit_time_clock(text, text, text, text, text[], jsonb, jsonb), private.require_time_clock_admin(),
  private.refuse_pin(uuid, text)
from public, anon, authenticated;

revoke all on function
  public.admin_create_time_clock_account(text, text, text), public.time_clock_board(), public.time_clock_check(uuid, text),
  public.time_clock_record(uuid, text, text), public.save_staff_members(jsonb), public.save_shift(uuid, uuid, timestamptz, timestamptz, text),
  public.delete_shift(uuid, text), public.approve_shifts(uuid[]), public.set_cut_off_start(date)
from public, anon;

grant execute on function
  public.admin_create_time_clock_account(text, text, text), public.time_clock_board(), public.time_clock_check(uuid, text),
  public.time_clock_record(uuid, text, text), public.save_staff_members(jsonb), public.save_shift(uuid, uuid, timestamptz, timestamptz, text),
  public.delete_shift(uuid, text), public.approve_shifts(uuid[]), public.set_cut_off_start(date)
to bayfront_user;

select count(*) as staff_ready, (select count(*) from public.staff_shifts) as shifts from public.staff_members;
