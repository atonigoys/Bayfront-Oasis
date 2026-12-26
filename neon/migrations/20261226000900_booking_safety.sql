-- Bayfront Oasis · Neon · booking safety
--
-- The venue hosts one confirmed event at a time. An event for 100 guests or
-- more takes the whole venue, so no table can be confirmed during it; smaller
-- events leave the restaurant open. This is enforced here, so it holds for
-- every way a reservation can be confirmed or moved. Requests may still be
-- pending for the same time: staff choose which one to confirm.
--
-- Safe to run more than once.

-- From this many guests an event takes the whole venue.
-- Keep in step with EXCLUSIVE_EVENT_GUESTS in src/lib/constants.ts.
create or replace function private.event_is_exclusive(p_guest_count integer)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_guest_count >= 100
$$;

-- The time an event holds the venue. Without an end time it holds it until
-- midnight; an end time at or before the start is on the following day.
create or replace function private.event_span(p_date date, p_start time, p_end time)
returns tsrange
language sql
immutable
set search_path = ''
as $$
  select tsrange(
    p_date + p_start,
    case
      when p_end is null then (p_date + 1)::timestamp
      when p_end <= p_start then p_date + 1 + p_end
      else p_date + p_end
    end
  )
$$;

-- The time a reservation occupies. A table without an end time counts at its arrival time only.
create or replace function private.booking_span(p_type public.reservation_type, p_date date, p_start time, p_end time)
returns tsrange
language sql
immutable
set search_path = ''
as $$
  select case
    when p_type = 'dining' and p_end is null then tsrange(p_date + p_start, p_date + p_start, '[]')
    else private.event_span(p_date, p_start, p_end)
  end
$$;

create or replace function private.bookings_one_event_at_a_time()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_other public.bookings%rowtype;
  v_when text;
  v_hint text := '';
begin
  if new.status <> 'confirmed' or new.is_sample then
    return new;
  end if;
  if tg_op = 'UPDATE'
     and old.reservation_type = new.reservation_type and old.status = new.status
     and old.event_date = new.event_date and old.start_time = new.start_time
     and old.end_time is not distinct from new.end_time
     and private.event_is_exclusive(old.guest_count) = private.event_is_exclusive(new.guest_count) then
    return new;
  end if;

  -- Two people confirming at the same moment take turns here.
  perform pg_advisory_xact_lock(hashtext('bayfront.event_calendar'));

  -- Two events always clash. A table clashes only with an event that takes the whole venue.
  select * into v_other
    from public.bookings b
   where b.id <> new.id
     and b.status = 'confirmed' and not b.is_sample
     and b.event_date between new.event_date - 1 and new.event_date + 1
     and case
           when b.reservation_type = 'event' and new.reservation_type = 'event' then true
           when b.reservation_type = 'event' then private.event_is_exclusive(b.guest_count)
           when new.reservation_type = 'event' then private.event_is_exclusive(new.guest_count)
           else false
         end
     and private.booking_span(b.reservation_type, b.event_date, b.start_time, b.end_time)
         && private.booking_span(new.reservation_type, new.event_date, new.start_time, new.end_time)
   order by (b.reservation_type = 'event') desc, b.event_date, b.start_time
   limit 1;
  if not found then
    return new;
  end if;

  v_when := v_other.reference || ' for ' || v_other.contact_name || ' on '
    || to_char(v_other.event_date, 'FMMon FMDD, YYYY') || ', '
    || to_char(v_other.event_date + v_other.start_time, 'FMHH12:MI AM')
    || case
         when v_other.end_time is not null then ' to ' || to_char(v_other.event_date + v_other.end_time, 'FMHH12:MI AM')
         when v_other.reservation_type = 'event' then ' to midnight (no end time set)'
         else ''
       end;

  -- When only a missing end time causes the clash, say how to resolve it.
  if new.reservation_type = 'event' and new.end_time is null
     and new.event_date + new.start_time < v_other.event_date + v_other.start_time then
    v_hint := ' This event has no end time, so it holds the venue until midnight. If it finishes earlier, edit it to add an end time, then confirm it.';
  elsif v_other.reservation_type = 'event' and v_other.end_time is null
     and v_other.event_date + v_other.start_time < new.event_date + new.start_time then
    v_hint := ' If that event finishes earlier, add its end time first.';
  end if;

  if new.reservation_type = 'dining' then
    raise exception 'The whole venue is reserved for an event at that time: %.%', v_when, v_hint using errcode = '23514';
  elsif v_other.reservation_type = 'dining' then
    raise exception 'An event for 100 guests or more takes the whole venue, but a table is already confirmed at that time: %. Move or cancel the table first.%', v_when, v_hint using errcode = '23514';
  end if;
  raise exception 'The venue is already booked at that time: %. Only one event can be confirmed at a time.%', v_when, v_hint using errcode = '23514';
end
$$;

-- Named to run after bookings_before_insert and bookings_before_update.
drop trigger if exists bookings_one_event_at_a_time on public.bookings;
create trigger bookings_one_event_at_a_time
  before insert or update on public.bookings
  for each row execute function private.bookings_one_event_at_a_time();

revoke all on function private.event_is_exclusive(integer) from public, anon;
revoke all on function private.event_span(date, time, time) from public, anon;
revoke all on function private.booking_span(public.reservation_type, date, time, time) from public, anon;
revoke all on function private.bookings_one_event_at_a_time() from public, anon;

-- Website requests: as before, and also refuses times that have passed, times
-- the venue is taken, repeats of the same request, and floods.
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

-- Repair: editing a reservation's date, time, guests, price or contact failed
-- with "malformed array literal" while its history entry was being written.
create or replace function private.bookings_after_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_changes text[] := '{}';
begin
  if tg_op = 'INSERT' then
    insert into public.booking_events (booking_id, type, description, meta, created_by, created_at)
    values (
      new.id,
      'created',
      case when new.source = 'website' then 'Reservation request received from the website' else 'Reservation created' end,
      jsonb_build_object('status', new.status, 'source', new.source),
      private.actor_id(),
      new.created_at
    );
    if new.source = 'website' and not new.is_sample then
      insert into public.notifications (type, title, body, link)
      values (
        'booking_request',
        'New reservation request',
        new.contact_name || ' · ' || to_char(new.event_date, 'FMMon FMDD, YYYY') || ' · ' || new.guest_count || case when new.guest_count = 1 then ' guest' else ' guests' end,
        '/admin/reservations/' || new.id
      );
    end if;
    return new;
  end if;

  if new.status is distinct from old.status then
    insert into public.booking_events (booking_id, type, description, meta, created_by)
    values (
      new.id,
      'status',
      'Status changed from ' || initcap(old.status::text) || ' to ' || initcap(new.status::text),
      jsonb_strip_nulls(jsonb_build_object('from', old.status, 'to', new.status, 'reason', new.cancelled_reason)),
      private.actor_id()
    );
  end if;

  if new.event_date is distinct from old.event_date then v_changes := array_append(v_changes, 'date'); end if;
  if new.start_time is distinct from old.start_time or new.end_time is distinct from old.end_time then v_changes := array_append(v_changes, 'time'); end if;
  if new.guest_count is distinct from old.guest_count then v_changes := array_append(v_changes, 'number of guests'); end if;
  if new.reservation_type is distinct from old.reservation_type or new.event_type_id is distinct from old.event_type_id then v_changes := array_append(v_changes, 'reservation type'); end if;
  if new.package_id is distinct from old.package_id then v_changes := array_append(v_changes, 'package'); end if;
  if new.quoted_total is distinct from old.quoted_total then v_changes := array_append(v_changes, 'quoted total'); end if;
  if new.deposit_required is distinct from old.deposit_required then v_changes := array_append(v_changes, 'required deposit'); end if;
  if new.contact_name is distinct from old.contact_name or new.contact_phone is distinct from old.contact_phone
     or new.contact_email is distinct from old.contact_email then v_changes := array_append(v_changes, 'contact details'); end if;

  if cardinality(v_changes) > 0 then
    insert into public.booking_events (booking_id, type, description, meta, created_by)
    values (
      new.id,
      'updated',
      'Updated ' || array_to_string(v_changes, ', '),
      jsonb_strip_nulls(jsonb_build_object(
        'event_date', case when new.event_date is distinct from old.event_date then new.event_date end,
        'start_time', case when new.start_time is distinct from old.start_time then new.start_time end,
        'guest_count', case when new.guest_count is distinct from old.guest_count then new.guest_count end,
        'quoted_total', case when new.quoted_total is distinct from old.quoted_total then new.quoted_total end
      )),
      private.actor_id()
    );
  end if;

  return new;
end
$$;
