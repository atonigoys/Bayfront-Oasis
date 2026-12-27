-- Bayfront Oasis · Neon · allow simple time clock PINs
--
-- The owner prefers PINs that staff remember easily, so any 4 digits are accepted.
-- Wrong tries still lock a name. Needs 20261228001000_time_clock.sql. Safe to run more than once.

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

select position('too easy' in prosrc) = 0 as easy_pins_allowed from pg_proc where oid = 'public.save_staff_members(jsonb)'::regprocedure;
