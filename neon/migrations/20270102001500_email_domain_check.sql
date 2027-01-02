-- Bayfront Oasis · Neon · a stricter check on the email address in website reservation requests
--
-- The earlier check only looked for "something@something.something", so an address with a
-- malformed domain such as x@y..com was accepted. The domain must now be made of labels of
-- letters, digits and hyphens joined by single dots, none starting or ending with a hyphen,
-- and end in a part of two or more characters that starts with a letter. Ordinary addresses,
-- including plus signs and subdomains, are accepted as before.
--
-- Nothing already stored is changed or re-checked. Needs 20261230001200_backend_audit.sql.
-- Safe to run more than once.

-- Keep in step with emailPattern in src/features/reservations-public/api.ts.
create or replace function private.is_valid_email(p_email text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(
    char_length(p_email) <= 254
    and p_email ~* '^[^@\s]+@([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]([a-z0-9-]{0,61}[a-z0-9])$',
    false
  )
$$;

-- As in 20261230001200_backend_audit.sql; only the email check has changed.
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
  if not private.is_valid_email(v_email) then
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
