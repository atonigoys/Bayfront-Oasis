-- Bayfront Oasis · Neon · fixes from the December 30, 2026 backend audit
--
--   1. Website reservation hours (10:00 AM to 9:00 PM, in half hours) are checked here too, not only by the form.
--   2. Approving staff hours is written to the audit log.
--   3. Changing a person's job on the time clock is written to the audit log.
--
-- Needs 20261228001100_simple_pins.sql. Safe to run more than once.

-- As in 20261226000900_booking_safety.sql, plus the reservation hours.
-- Keep in step with RESERVATION_HOURS in src/lib/constants.ts.
create or replace function public.create_booking_request(
  p_full_name text,
  p_phone text,
  p_email text,
  p_reservation_type public.reservation_type,
  p_event_date date,
  p_start_time time,
  p_guest_count integer,
  p_event_type_id uuid default null,
  p_package_id uuid default null,
  p_special_requests text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text := btrim(coalesce(p_full_name, ''));
  v_phone text := btrim(coalesce(p_phone, ''));
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_digits text := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
  v_requests text := nullif(btrim(coalesce(p_special_requests, '')), '');
  v_today date := public.business_today();
  v_customer_id uuid;
  v_booking public.bookings%rowtype;
  v_event_type_id uuid := p_event_type_id;
  v_package_id uuid := p_package_id;
begin
  if not coalesce((select s.reservations_enabled from public.business_settings s where s.id = 1), true) then
    raise exception 'Online reservations are not being accepted at the moment. Please contact us directly.' using errcode = '23514';
  end if;
  if char_length(v_name) < 2 or char_length(v_name) > 160 then
    raise exception 'Please enter your full name.' using errcode = '22023';
  end if;
  if char_length(v_digits) < 7 or char_length(v_digits) > 15 or char_length(v_phone) > 40 then
    raise exception 'Please enter a valid contact number.' using errcode = '22023';
  end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or char_length(v_email) > 254 then
    raise exception 'Please enter a valid email address.' using errcode = '22023';
  end if;
  if p_reservation_type is null then
    raise exception 'Please choose a reservation type.' using errcode = '22023';
  end if;
  if p_event_date is null or p_event_date < v_today then
    raise exception 'Please choose a date from today onwards.' using errcode = '22023';
  end if;
  if p_event_date > v_today + 730 then
    raise exception 'Please choose a date within the next two years.' using errcode = '22023';
  end if;
  if p_start_time is null then
    raise exception 'Please choose a preferred time.' using errcode = '22023';
  end if;
  if p_event_date = v_today and p_start_time <= (now() at time zone 'Asia/Manila')::time then
    raise exception 'That time has already passed today. Please choose a later time.' using errcode = '22023';
  end if;
  if p_start_time < time '10:00' or p_start_time > time '21:00' then
    raise exception 'Please choose a time from 10:00 AM to 9:00 PM.' using errcode = '22023';
  end if;
  if extract(epoch from p_start_time)::numeric % 1800 <> 0 then
    raise exception 'Please choose a time on the hour or half hour.' using errcode = '22023';
  end if;
  if p_guest_count is null or p_guest_count < 1 or p_guest_count > 2000 then
    raise exception 'Please enter the number of guests.' using errcode = '22023';
  end if;
  if v_requests is not null and char_length(v_requests) > 2000 then
    raise exception 'Please keep additional requests under 2,000 characters.' using errcode = '22023';
  end if;

  if p_reservation_type = 'dining' then
    v_event_type_id := null;
    v_package_id := null;
  else
    if v_event_type_id is not null and not exists (
      select 1 from public.event_types t where t.id = v_event_type_id and t.is_published
    ) then
      raise exception 'That event type is not available.' using errcode = '22023';
    end if;
    if v_package_id is not null then
      select p.event_type_id into v_event_type_id
        from public.event_packages p
        join public.event_types t on t.id = p.event_type_id
       where p.id = v_package_id and p.is_active and not p.is_sample and t.is_published;
      if not found then
        raise exception 'That package is not available.' using errcode = '22023';
      end if;
    end if;
  end if;

  if p_reservation_type = 'event' and exists (
    select 1 from public.bookings b
     where b.reservation_type = 'event' and b.status = 'confirmed' and not b.is_sample
       and b.event_date between p_event_date - 1 and p_event_date
       and private.event_span(b.event_date, b.start_time, b.end_time) @> (p_event_date + p_start_time)
  ) then
    raise exception 'The venue is already booked for an event at that date and time. Please choose another date or time.' using errcode = '23514';
  end if;

  if p_reservation_type = 'dining' and exists (
    select 1 from public.bookings b
     where b.reservation_type = 'event' and b.status = 'confirmed' and not b.is_sample
       and private.event_is_exclusive(b.guest_count)
       and b.event_date between p_event_date - 1 and p_event_date
       and private.event_span(b.event_date, b.start_time, b.end_time) @> (p_event_date + p_start_time)
  ) then
    raise exception 'The whole venue is reserved for a private event at that date and time. Please choose another date or time.' using errcode = '23514';
  end if;

  -- One request at a time from here, so simultaneous submissions cannot slip past the limits.
  perform pg_advisory_xact_lock(hashtext('bayfront.website_request'));

  if exists (
    select 1 from public.bookings b
     where b.source = 'website' and b.status = 'pending'
       and b.event_date = p_event_date and b.start_time = p_start_time
       and lower(b.contact_email) = v_email
  ) then
    raise exception 'We already have your request for that date and time. Our team will get back to you.' using errcode = '23514';
  end if;

  -- A ceiling for the whole website, whatever names and numbers are used.
  if (
    select count(*) from public.bookings b
     where b.source = 'website' and b.created_at > now() - interval '1 hour'
  ) >= 20 then
    raise exception 'We are receiving many requests right now. Please try again in an hour, or contact us directly.' using errcode = '23514';
  end if;

  -- A light guard against repeated submissions from the same contact.
  if (
    select count(*) from public.bookings b
     where b.source = 'website'
       and b.created_at > now() - interval '24 hours'
       and (lower(b.contact_email) = v_email
         or right(regexp_replace(b.contact_phone, '\D', '', 'g'), 10) = right(v_digits, 10))
  ) >= 5 then
    raise exception 'We have already received several requests from you today. Please contact us directly so we can help.' using errcode = '23514';
  end if;

  select c.id into v_customer_id
    from public.customers c
   where not c.is_sample
     and (lower(c.email) = v_email
       or (char_length(v_digits) >= 10 and right(c.phone_digits, 10) = right(v_digits, 10)))
   order by (lower(c.email) = v_email) desc nulls last, c.created_at
   limit 1;

  if v_customer_id is null then
    insert into public.customers (full_name, phone, email)
    values (v_name, v_phone, v_email)
    returning id into v_customer_id;
  end if;

  insert into public.bookings (
    customer_id, contact_name, contact_phone, contact_email, reservation_type,
    event_type_id, package_id, event_date, start_time, guest_count,
    status, special_requests, source
  ) values (
    v_customer_id, v_name, v_phone, v_email, p_reservation_type,
    v_event_type_id, v_package_id, p_event_date, p_start_time, p_guest_count,
    'pending', v_requests, 'website'
  )
  returning * into v_booking;

  return jsonb_build_object(
    'reference', v_booking.reference,
    'status', v_booking.status,
    'reservation_type', v_booking.reservation_type,
    'event_date', v_booking.event_date,
    'start_time', v_booking.start_time,
    'guest_count', v_booking.guest_count,
    'contact_name', v_booking.contact_name,
    'contact_email', v_booking.contact_email
  );
end
$$;

-- As in 20261228001000_time_clock.sql, plus one audit entry for each shift approved.
create or replace function public.approve_shifts(p_shift_ids uuid[])
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_shift public.staff_shifts;
  v_count integer := 0;
begin
  perform private.require_time_clock_admin();
  for v_shift in
    update public.staff_shifts
       set approved_at = now(), approved_by = private.actor_id(), updated_at = now()
     where id = any (p_shift_ids) and clock_out is not null and approved_at is null
    returning *
  loop
    v_count := v_count + 1;
    perform private.audit_time_clock('update', 'staff_shifts', v_shift.id::text,
      (select m.name from public.staff_members m where m.id = v_shift.staff_member_id), array['approved_at'],
      jsonb_build_object('approved_at', null), jsonb_build_object('approved_at', v_shift.approved_at));
  end loop;
  return v_count;
end
$$;

-- As in 20261228001100_simple_pins.sql, plus the job in the audit log.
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
  v_job text;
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
    v_job := left(btrim(coalesce(v_row ->> 'job', '')), 40);
    v_pin := nullif(v_row ->> 'pin', '');
    v_active := coalesce((v_row ->> 'is_active')::boolean, true);
    if char_length(v_name) < 2 or char_length(v_name) > 60 then
      raise exception 'Enter a name for staff %.', v_n using errcode = '22023';
    end if;
    if v_pin is not null and v_pin !~ '^[0-9]{4}$' then
      raise exception 'The PIN for % must be 4 digits.', v_name using errcode = '22023';
    end if;

    if v_id is null then
      insert into public.staff_members (name, job, is_active, sort_order)
      values (v_name, v_job, v_active, v_n)
      returning id into v_id;
      perform private.audit_time_clock('insert', 'staff_members', v_id::text, v_name, null, null, jsonb_build_object('name', v_name, 'job', v_job));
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
        case when v_before.job <> v_job then 'job' end,
        case when v_before.is_active <> v_active then 'on_time_clock' end,
        case when v_pin is not null then 'pin' end], null);
      update public.staff_members
         set name = v_name, job = v_job, is_active = v_active, sort_order = v_n, updated_at = now()
       where id = v_id;
      if cardinality(v_fields) > 0 then
        perform private.audit_time_clock('update', 'staff_members', v_id::text, v_name, v_fields,
          jsonb_build_object('name', v_before.name, 'job', v_before.job, 'on_time_clock', v_before.is_active),
          jsonb_build_object('name', v_name, 'job', v_job, 'on_time_clock', v_active));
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
