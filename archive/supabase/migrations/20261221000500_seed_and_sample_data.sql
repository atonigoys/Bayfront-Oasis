-- Bayfront Oasis · 05 · Starting content and the optional sample dataset
--
-- Starting content is limited to what is known about the business: its name,
-- the six event categories, and neutral introductory copy. No packages, menu
-- items, prices or contact details are invented here; they are entered by the
-- business from the dashboard.

-- ---------------------------------------------------------------------------
-- Who did it: stamp the signed-in staff member on new and edited rows
-- ---------------------------------------------------------------------------
create or replace function private.stamp_created_by()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.created_by := coalesce(private.actor_id(), new.created_by);
  return new;
end
$$;

create or replace function private.stamp_updated_by()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.updated_by := coalesce(private.actor_id(), new.updated_by);
  return new;
end
$$;

create trigger customers_stamp_created_by before insert on public.customers
  for each row execute function private.stamp_created_by();
create trigger expenses_stamp_created_by before insert on public.expenses
  for each row execute function private.stamp_created_by();
create trigger booking_events_stamp_created_by before insert on public.booking_events
  for each row execute function private.stamp_created_by();
create trigger business_settings_stamp_updated_by before insert or update on public.business_settings
  for each row execute function private.stamp_updated_by();
create trigger site_content_stamp_updated_by before insert or update on public.site_content
  for each row execute function private.stamp_updated_by();

-- Payments recorded against sample records are sample records too.
create or replace function private.payments_inherit_sample()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not new.is_sample then
    new.is_sample := coalesce(
      (select s.is_sample from public.sales s where s.id = new.sale_id),
      (select b.is_sample from public.bookings b where b.id = new.booking_id),
      false
    );
  end if;
  return new;
end
$$;

create trigger payments_inherit_sample before insert on public.payments
  for each row execute function private.payments_inherit_sample();

-- The audit trail skips bulk sample loads (one summary entry is written instead).
create or replace function private.audit_suspended()
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce(current_setting('bayfront.skip_audit', true), '') = 'on'
$$;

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
  if private.audit_suspended() then
    return coalesce(new, old);
  end if;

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
     -- Housekeeping columns and columns the database computes from others are not changes in themselves.
     where n.key not in ('updated_at', 'updated_by', 'last_seen_at', 'phone_digits', 'balance_due', 'line_total', 'payment_date')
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
    coalesce(v_row ->> 'reference', v_row ->> 'full_name', v_row ->> 'name', v_row ->> 'title',
             v_row ->> 'business_name', v_row ->> 'description', v_row ->> 'author_name', v_row ->> 'caption'),
    v_changed,
    v_old,
    v_new
  );

  return coalesce(new, old);
end
$$;

-- ---------------------------------------------------------------------------
-- Starting content
-- ---------------------------------------------------------------------------
insert into public.business_settings (id) values (1) on conflict (id) do nothing;

insert into public.event_types (slug, name, summary, description, sort_order) values
  ('weddings', 'Weddings',
   'Ceremonies and receptions by the water.',
   'Say your vows and celebrate with the people who matter most, with the bay as your backdrop. Tell us about the day you have in mind and our team will help you plan each part of it.',
   10),
  ('birthday-celebrations', 'Birthday Celebrations',
   'Milestones and yearly traditions, marked properly.',
   'From a first birthday to a seventieth, gather your guests for good food and an easy afternoon or evening by the bay.',
   20),
  ('anniversaries', 'Anniversaries',
   'An evening set aside for the two of you, or for everyone who shared the years.',
   'Mark the years together with a quiet dinner for two or a gathering of family and friends.',
   30),
  ('corporate-gatherings', 'Corporate Gatherings',
   'Company dinners, team days and client events.',
   'Bring your team or your clients together away from the office. Share your programme and headcount and we will arrange the space and the menu around it.',
   40),
  ('family-celebrations', 'Family Celebrations',
   'Reunions, christenings, graduations and homecomings.',
   'A comfortable setting for the occasions that bring the whole family to one table.',
   50),
  ('private-events', 'Private Events',
   'The venue arranged around your own occasion.',
   'Planning something that does not fit a category? Tell us what you have in mind and we will work out the details with you.',
   60)
on conflict (slug) do nothing;

insert into public.site_content (key, content) values
  ('home_hero', jsonb_build_object(
    'title', 'Bayfront Oasis',
    'tagline', 'Where Memorable Moments Meet Exceptional Hospitality.',
    'description', 'Experience exceptional dining, meaningful celebrations, and unforgettable gatherings at Bayfront-Oasis Events Place & Resto Bar.',
    'primary_label', 'Explore Our Venue',
    'secondary_label', 'Reserve Your Experience',
    'image_url', null
  )),
  ('home_intro', jsonb_build_object(
    'heading', 'A place by the bay for the table you share and the days you celebrate.',
    'body', 'Bayfront Oasis is an events place and resto bar on the waterfront. Come for a meal and stay for the sunset, or let us host the occasion you have been planning.',
    'image_url', null
  )),
  ('about', jsonb_build_object(
    'heading', 'A welcoming place on the waterfront',
    'introduction', 'Bayfront-Oasis Events Place & Resto Bar is a waterfront destination for dining and special occasions. It is one address for an unhurried meal, a drink as the light changes over the bay, and the celebrations that families and companies plan months ahead.',
    'story_heading', 'Our story',
    'story', '',
    'philosophy_heading', 'How we host',
    'philosophy', 'We believe hospitality is attention. Guests should feel expected when they arrive and unhurried while they stay, whether they have booked a table for two or the whole venue.',
    'dining_heading', 'The dining experience',
    'dining', 'The resto bar serves food and drinks through the day and into the evening. Reserve a table ahead for sunset, or speak to us about set menus for a group.',
    'highlights', jsonb_build_array(
      jsonb_build_object('title', 'On the waterfront', 'body', 'A setting beside the bay for meals and celebrations alike.'),
      jsonb_build_object('title', 'Events place', 'body', 'Space for weddings, birthdays, anniversaries, corporate gatherings and private events.'),
      jsonb_build_object('title', 'Resto bar', 'body', 'Food and drinks for an easy lunch, dinner, or an evening out.')
    ),
    'image_url', null,
    'secondary_image_url', null
  )),
  ('events_intro', jsonb_build_object(
    'heading', 'Events and celebrations',
    'body', 'Choose the kind of occasion you are planning to see how we can host it. Packages and pricing are arranged with our team, so send an inquiry and we will reply with what is available for your date.'
  )),
  ('dining_intro', jsonb_build_object(
    'heading', 'Restaurant and bar',
    'body', 'Our menu, by category. Availability is updated by our team through the day.',
    'image_url', null
  )),
  ('gallery_intro', jsonb_build_object(
    'heading', 'Gallery',
    'body', 'The bay, the rooms, the table and the celebrations held here.'
  )),
  ('contact_intro', jsonb_build_object(
    'heading', 'Visit or get in touch',
    'body', 'For reservations, event inquiries and anything else, reach us through the details below or send a reservation request online.'
  ))
on conflict (key) do nothing;

-- ---------------------------------------------------------------------------
-- Optional sample dataset
-- Loaded only when an administrator asks for it, flagged on every row, never
-- shown to website visitors, and removable in one step.
-- ---------------------------------------------------------------------------
create or replace function public.load_sample_data()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := public.business_today();
  v_start date := v_today - 150;
  v_day date;
  v_cat uuid;
  v_product_ids uuid[];
  v_product_names text[];
  v_product_prices numeric[];
  v_customer_ids uuid[];
  v_customer uuid;
  v_sale uuid;
  v_booking uuid;
  v_booking_date date;
  v_event record;
  v_pkg record;
  v_n integer;
  v_items integer;
  v_pick integer;
  v_roll double precision;
  v_total numeric;
  v_ts timestamptz;
  v_method public.payment_method;
  v_status public.booking_status;
  v_quote numeric;
  v_sales integer := 0;
  v_bookings integer := 0;
  v_expenses integer := 0;
  i integer;
  j integer;
begin
  if not private.is_admin() then
    raise exception 'Only an administrator can load sample data.' using errcode = '42501';
  end if;
  if exists (select 1 from public.business_settings s where s.id = 1 and s.sample_data_loaded) then
    raise exception 'Sample data is already loaded. Remove it before loading it again.' using errcode = '23505';
  end if;

  perform set_config('bayfront.skip_audit', 'on', true);
  perform setseed(0.4217);

  -- Menu ------------------------------------------------------------------
  insert into public.product_categories (name, kind, description, sort_order, is_sample)
  values ('Starters', 'food', 'Small plates to begin with.', 10, true) returning id into v_cat;
  insert into public.products (category_id, name, description, price, sort_order, is_sample) values
    (v_cat, 'Crispy Calamari', 'Lightly battered squid with garlic aioli.', 320, 10, true),
    (v_cat, 'Tuna Kinilaw', 'Fresh tuna cured in vinegar, calamansi and chili.', 360, 20, true),
    (v_cat, 'Sisig Bites', 'Sizzling chopped pork on crisp wonton cups.', 290, 30, true);

  insert into public.product_categories (name, kind, description, sort_order, is_sample)
  values ('Mains', 'food', 'Plates for the table.', 20, true) returning id into v_cat;
  insert into public.products (category_id, name, description, price, sort_order, is_sample) values
    (v_cat, 'Grilled Liempo', 'Charcoal-grilled pork belly with atchara.', 420, 10, true),
    (v_cat, 'Chicken Inasal', 'Half chicken marinated in calamansi and annatto.', 390, 20, true),
    (v_cat, 'Garlic Butter Prawns', 'Prawns in garlic butter with steamed rice.', 620, 30, true),
    (v_cat, 'Seafood Kare-Kare', 'Mixed seafood in peanut sauce with bagoong.', 680, 40, true),
    (v_cat, 'Beef Salpicao', 'Tender beef cubes in garlic and olive oil.', 560, 50, true);

  insert into public.product_categories (name, kind, description, sort_order, is_sample)
  values ('Desserts', 'food', 'Something sweet to finish.', 30, true) returning id into v_cat;
  insert into public.products (category_id, name, description, price, sort_order, is_sample) values
    (v_cat, 'Leche Flan', 'Classic caramel custard.', 180, 10, true),
    (v_cat, 'Halo-Halo', 'Shaved ice with sweet beans, fruit and ube.', 220, 20, true);

  insert into public.product_categories (name, kind, description, sort_order, is_sample)
  values ('Drinks', 'beverage', 'Juices, coffee and soft drinks.', 40, true) returning id into v_cat;
  insert into public.products (category_id, name, description, price, sort_order, is_sample) values
    (v_cat, 'Fresh Mango Shake', 'Ripe mango blended with ice.', 160, 10, true),
    (v_cat, 'Calamansi Juice', 'Freshly squeezed, lightly sweetened.', 120, 20, true),
    (v_cat, 'Brewed Coffee', 'Hot, by the cup.', 110, 30, true);

  insert into public.product_categories (name, kind, description, sort_order, is_sample)
  values ('Bar', 'beverage', 'Beer and cocktails.', 50, true) returning id into v_cat;
  insert into public.products (category_id, name, description, price, sort_order, is_sample) values
    (v_cat, 'Local Beer', 'Ice-cold bottle.', 110, 10, true),
    (v_cat, 'Bay Sunset Cocktail', 'Rum, mango and a splash of grenadine.', 280, 20, true),
    (v_cat, 'Classic Mojito', 'White rum, mint and lime.', 260, 30, true),
    (v_cat, 'Bucket of Beer (6)', 'Six bottles on ice.', 580, 40, true);

  select array_agg(p.id order by p.name), array_agg(p.name order by p.name), array_agg(p.price order by p.name)
    into v_product_ids, v_product_names, v_product_prices
    from public.products p where p.is_sample;

  -- Event packages ----------------------------------------------------------
  insert into public.event_packages (event_type_id, name, description, price, price_basis, min_guests, max_guests, inclusions, sort_order, is_sample)
  select t.id, v.name, v.description, v.price, v.price_basis, v.min_guests, v.max_guests, v.inclusions, v.sort_order, true
    from (values
      ('weddings', 'Sample Wedding Package', 'A placeholder package to show how packages appear.', 185000::numeric, 'per_event', 80, 150,
        array['Venue use for five hours', 'Plated dinner for up to 150 guests', 'Basic sound system', 'Bridal table styling'], 10),
      ('birthday-celebrations', 'Sample Birthday Package', 'A placeholder package to show how packages appear.', 950::numeric, 'per_guest', 30, 100,
        array['Buffet menu', 'Venue use for four hours', 'Table set-up'], 10),
      ('corporate-gatherings', 'Sample Corporate Package', 'A placeholder package to show how packages appear.', 1100::numeric, 'per_guest', 20, 120,
        array['Buffet lunch or dinner', 'Projector and screen', 'Coffee station'], 10)
    ) as v(slug, name, description, price, price_basis, min_guests, max_guests, inclusions, sort_order)
    join public.event_types t on t.slug = v.slug;

  -- Customers ---------------------------------------------------------------
  with ins as (
    insert into public.customers (full_name, phone, email, notes, is_sample, created_at)
    select v.name, '0917 555 01' || lpad(v.n::text, 2, '0'), 'guest' || v.n || '@example.com', v.notes, true,
           (v_start + (v.n * 3))::timestamp at time zone 'Asia/Manila'
      from (values
        (1, 'Maria Santos', 'Prefers a table near the water.'),
        (2, 'Jose Reyes', null),
        (3, 'Ana Dela Cruz', 'Celebrates her anniversary here each year.'),
        (4, 'Miguel Garcia', null),
        (5, 'Carmela Bautista', 'Books for company dinners.'),
        (6, 'Ramon Villanueva', null),
        (7, 'Liza Mendoza', null),
        (8, 'Paolo Aquino', 'Allergic to shellfish.'),
        (9, 'Teresa Ramos', null),
        (10, 'Daniel Navarro', null),
        (11, 'Grace Fernandez', null),
        (12, 'Victor Castillo', 'Corporate account contact.'),
        (13, 'Isabel Torres', null),
        (14, 'Northpoint Trading Corp.', 'Company account. Contact: accounts office.')
      ) as v(n, name, notes)
    returning id
  )
  select array_agg(id) into v_customer_ids from ins;

  -- Restaurant sales: one loop per day ---------------------------------------
  v_day := v_start;
  while v_day <= v_today loop
    v_n := 3 + floor(random() * 5)::int + case when extract(isodow from v_day) >= 5 then 3 else 0 end;
    for i in 1..v_n loop
      v_roll := random();
      v_customer := case when v_roll < 0.32
        then v_customer_ids[1 + floor(random() * 13)::int] end;
      v_ts := (v_day + make_interval(mins => 660 + floor(random() * 630)::int)) at time zone 'Asia/Manila';
      if v_ts > now() then
        v_ts := now() - make_interval(mins => floor(random() * 30)::int);
      end if;

      insert into public.sales (customer_id, category, sale_date, discount_type, discount_value, is_sample, created_at)
      values (
        v_customer, 'restaurant', v_day,
        case when random() < 0.08 then 'percent' else 'none' end::public.discount_type,
        10, true, v_ts
      )
      returning id into v_sale;

      v_items := 1 + floor(random() * 4)::int;
      for j in 1..v_items loop
        v_pick := 1 + floor(random() * array_length(v_product_ids, 1))::int;
        insert into public.sale_items (sale_id, product_id, description, quantity, unit_price, sort_order, created_at)
        values (v_sale, v_product_ids[v_pick], v_product_names[v_pick], 1 + floor(random() * 3)::int, v_product_prices[v_pick], j, v_ts);
      end loop;

      select s.total into v_total from public.sales s where s.id = v_sale;
      v_roll := random();
      v_method := case
        when v_roll < 0.52 then 'cash'
        when v_roll < 0.88 then 'gcash'
        when v_roll < 0.96 then 'bank_transfer'
        else 'other'
      end::public.payment_method;

      v_roll := random();
      if v_customer is null or v_roll < 0.86 then
        insert into public.payments (sale_id, kind, method, amount, paid_at, is_sample, created_at,
                                     reference_no)
        values (v_sale, 'payment', v_method, v_total, v_ts, true, v_ts,
                case when v_method = 'gcash' then 'GC' || lpad(floor(random() * 1e9)::bigint::text, 9, '0') end);
      elsif v_roll < 0.94 then
        insert into public.payments (sale_id, kind, method, amount, paid_at, is_sample, created_at)
        values (v_sale, 'payment', v_method, round(v_total * 0.5, 0), v_ts, true, v_ts);
      end if;
      v_sales := v_sales + 1;
    end loop;
    v_day := v_day + 1;
  end loop;

  -- Reservations and event sales ---------------------------------------------
  for i in 1..22 loop
    v_booking_date := v_start + 6 + (i * 8) + floor(random() * 4)::int;
    select t.id, t.name, t.slug into v_event
      from public.event_types t order by t.sort_order offset ((i - 1) % 6) limit 1;
    select p.id, p.price, p.price_basis into v_pkg
      from public.event_packages p where p.event_type_id = v_event.id and p.is_sample limit 1;
    v_customer := v_customer_ids[1 + ((i * 5) % 14)];
    v_n := 30 + floor(random() * 90)::int;
    v_quote := case
      when v_pkg.id is null then round((35000 + random() * 60000)::numeric, -2)
      when v_pkg.price_basis = 'per_guest' then v_pkg.price * v_n
      else v_pkg.price
    end;
    v_status := case
      when v_booking_date < v_today - 2 then case when i % 9 = 0 then 'cancelled' else 'completed' end
      when v_booking_date <= v_today + 45 then case when i % 4 = 0 then 'pending' else 'confirmed' end
      else 'pending'
    end::public.booking_status;
    v_ts := ((v_booking_date - 35 - floor(random() * 20)::int) + interval '10 hours') at time zone 'Asia/Manila';
    if v_ts > now() then
      v_ts := now() - make_interval(days => 1 + floor(random() * 5)::int);
    end if;

    insert into public.bookings (
      customer_id, contact_name, contact_phone, contact_email, reservation_type, event_type_id, package_id,
      event_date, start_time, end_time, guest_count, status, special_requests, quoted_total, deposit_required,
      source, cancelled_reason, is_sample, created_at
    )
    select c.id, c.full_name, c.phone, c.email, 'event', v_event.id, v_pkg.id,
           v_booking_date, time '17:00', time '22:00', v_n, 'pending',
           case when i % 3 = 0 then 'Please arrange a table for the cake near the stage.' end,
           case when v_status = 'pending' and i % 2 = 0 then null else v_quote end,
           case when v_status = 'pending' and i % 2 = 0 then 0 else round(v_quote * 0.3, -2) end,
           case when i % 3 = 0 then 'website' else 'staff' end::public.booking_source,
           null, true, v_ts
      from public.customers c where c.id = v_customer
    returning id into v_booking;

    if v_status in ('confirmed', 'completed') then
      update public.bookings set status = 'confirmed' where id = v_booking;
      insert into public.payments (booking_id, kind, method, amount, paid_at, is_sample, created_at, notes)
      values (v_booking, 'payment', case when i % 2 = 0 then 'bank_transfer' else 'gcash' end::public.payment_method,
              round(v_quote * 0.3, -2), v_ts + interval '2 days', true, v_ts + interval '2 days', 'Reservation deposit');
    end if;

    if v_status = 'completed' then
      update public.bookings set status = 'completed' where id = v_booking;
      v_sale := public.convert_booking_to_sale(v_booking);
      update public.sales set created_at = (v_booking_date + interval '21 hours') at time zone 'Asia/Manila' where id = v_sale;
      select s.total - s.amount_paid into v_total from public.sales s where s.id = v_sale;
      if v_total > 0 and i % 5 <> 0 then
        insert into public.payments (sale_id, kind, method, amount, paid_at, is_sample, created_at, notes)
        values (v_sale, 'payment', case when i % 3 = 0 then 'cash' else 'bank_transfer' end::public.payment_method,
                v_total, (v_booking_date + interval '21 hours') at time zone 'Asia/Manila', true,
                (v_booking_date + interval '21 hours') at time zone 'Asia/Manila', 'Balance settled on the event day');
      end if;
      v_sales := v_sales + 1;
    elsif v_status = 'cancelled' then
      update public.bookings set status = 'cancelled', cancelled_reason = 'Guest changed plans' where id = v_booking;
    end if;
    v_bookings := v_bookings + 1;
  end loop;

  -- A few dining reservations around today
  for i in 1..8 loop
    v_customer := v_customer_ids[1 + ((i * 3) % 13)];
    insert into public.bookings (
      customer_id, contact_name, contact_phone, contact_email, reservation_type,
      event_date, start_time, guest_count, status, special_requests, source, is_sample, created_at
    )
    select c.id, c.full_name, c.phone, c.email, 'dining',
           v_today + (i - 3), (time '17:30' + make_interval(mins => 30 * (i % 5))), 2 + (i % 6),
           case when i % 3 = 0 then 'pending' else 'confirmed' end::public.booking_status,
           case when i % 4 = 0 then 'Window table if possible.' end,
           case when i % 2 = 0 then 'website' else 'phone' end::public.booking_source,
           true, now() - make_interval(days => 6 - (i % 5), hours => i)
      from public.customers c where c.id = v_customer;
    v_bookings := v_bookings + 1;
  end loop;

  -- Expenses ----------------------------------------------------------------
  v_day := v_start;
  while v_day <= v_today loop
    if extract(isodow from v_day) in (2, 5) then
      insert into public.expenses (expense_date, category, description, payee, amount, payment_method, is_sample)
      values (v_day, 'ingredients_supplies', 'Market and seafood supply', 'Wet market suppliers',
              round((9000 + random() * 9000)::numeric, 0), 'cash', true);
      v_expenses := v_expenses + 1;
    end if;
    if extract(day from v_day) in (15, 30) or (extract(day from v_day) = 28 and extract(month from v_day) = 2) then
      insert into public.expenses (expense_date, category, description, payee, amount, payment_method, is_sample)
      values (v_day, 'payroll', 'Staff payroll', 'Staff', round((52000 + random() * 9000)::numeric, 0), 'bank_transfer', true);
      v_expenses := v_expenses + 1;
    end if;
    if extract(day from v_day) = 10 then
      insert into public.expenses (expense_date, category, description, payee, amount, payment_method, is_sample)
      values (v_day, 'utilities', 'Electricity and water', 'Utility providers', round((16000 + random() * 6000)::numeric, 0), 'bank_transfer', true);
      v_expenses := v_expenses + 1;
    end if;
    if extract(day from v_day) = 5 then
      insert into public.expenses (expense_date, category, description, payee, amount, payment_method, is_sample)
      values (v_day, 'operational', 'Cleaning supplies and gas', 'General supplier', round((6000 + random() * 3000)::numeric, 0), 'cash', true);
      v_expenses := v_expenses + 1;
    end if;
    if random() < 0.035 then
      insert into public.expenses (expense_date, category, description, payee, amount, payment_method, is_sample)
      values (v_day,
              (array['maintenance', 'equipment', 'event_preparation', 'miscellaneous'])[1 + floor(random() * 4)::int]::public.expense_category,
              (array['Aircon servicing', 'Replacement glassware', 'Event styling materials', 'Permit renewal fee'])[1 + floor(random() * 4)::int],
              'Various', round((2500 + random() * 14000)::numeric, 0), 'cash', true);
      v_expenses := v_expenses + 1;
    end if;
    v_day := v_day + 1;
  end loop;

  -- Website samples (visible to signed-in staff only) -------------------------
  insert into public.gallery_images (image_url, caption, category, sort_order, is_sample) values
    ('/images/stock/bay-morning.jpg', 'Sample image: morning light on the bay', 'waterfront', 10, true),
    ('/images/stock/venue-terrace.jpg', 'Sample image: terrace dining', 'venue', 20, true),
    ('/images/stock/dining-table.jpg', 'Sample image: dinner service', 'dining', 30, true),
    ('/images/stock/event-wedding.jpg', 'Sample image: ceremony set-up', 'events', 40, true),
    ('/images/stock/venue-interior.jpg', 'Sample image: dining room', 'interiors', 50, true),
    ('/images/stock/bar-pour.jpg', 'Sample image: at the bar', 'dining', 60, true),
    ('/images/stock/event-anniversary.jpg', 'Sample image: long table', 'events', 70, true),
    ('/images/stock/venue-pavilion.jpg', 'Sample image: by the water', 'waterfront', 80, true),
    ('/images/stock/dining-plate.jpg', 'Sample image: from the kitchen', 'dining', 90, true);

  insert into public.testimonials (author_name, author_detail, quote, sort_order, is_sample) values
    ('Sample guest', 'Wedding reception', 'This is a sample testimonial. Replace it with the words of a real guest, with their permission.', 10, true),
    ('Sample guest', 'Company dinner', 'This is a sample testimonial. Replace it with the words of a real guest, with their permission.', 20, true);

  update public.business_settings set sample_data_loaded = true where id = 1;
  perform set_config('bayfront.skip_audit', 'off', true);

  insert into public.audit_logs (actor_id, actor_name, action, table_name, record_id, record_label, new_data)
  select private.actor_id(), (select p.full_name from public.profiles p where p.id = private.actor_id()),
         'insert', 'sample_data', 'sample', 'Sample data loaded',
         jsonb_build_object('sales', v_sales, 'bookings', v_bookings, 'expenses', v_expenses);

  return jsonb_build_object('sales', v_sales, 'bookings', v_bookings, 'expenses', v_expenses);
end
$$;

-- Removes every sample row. Sample customers, categories or products that real
-- records now depend on are kept and simply stop being marked as samples.
create or replace function public.clear_sample_data()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sales integer;
  v_bookings integer;
  v_expenses integer;
begin
  if not private.is_admin() then
    raise exception 'Only an administrator can remove sample data.' using errcode = '42501';
  end if;

  perform set_config('bayfront.skip_audit', 'on', true);

  update public.bookings set sale_id = null
   where sale_id in (select s.id from public.sales s where s.is_sample);

  delete from public.payments p
   where p.is_sample
      or p.sale_id in (select s.id from public.sales s where s.is_sample)
      or p.booking_id in (select b.id from public.bookings b where b.is_sample);

  delete from public.sales where is_sample;
  get diagnostics v_sales = row_count;

  delete from public.bookings where is_sample;
  get diagnostics v_bookings = row_count;

  delete from public.expenses where is_sample;
  get diagnostics v_expenses = row_count;

  delete from public.notifications n where n.link like '/admin/reservations/%'
     and not exists (select 1 from public.bookings b where '/admin/reservations/' || b.id = n.link);

  delete from public.gallery_images where is_sample;
  delete from public.testimonials where is_sample;
  delete from public.event_packages where is_sample;

  delete from public.customers c
   where c.is_sample
     and not exists (select 1 from public.bookings b where b.customer_id = c.id)
     and not exists (select 1 from public.sales s where s.customer_id = c.id);
  update public.customers set is_sample = false where is_sample;

  delete from public.products where is_sample;
  delete from public.product_categories pc
   where pc.is_sample and not exists (select 1 from public.products p where p.category_id = pc.id);
  update public.product_categories set is_sample = false where is_sample;

  update public.business_settings set sample_data_loaded = false where id = 1;
  perform set_config('bayfront.skip_audit', 'off', true);

  insert into public.audit_logs (actor_id, actor_name, action, table_name, record_id, record_label, old_data)
  select private.actor_id(), (select p.full_name from public.profiles p where p.id = private.actor_id()),
         'delete', 'sample_data', 'sample', 'Sample data removed',
         jsonb_build_object('sales', v_sales, 'bookings', v_bookings, 'expenses', v_expenses);

  return jsonb_build_object('sales', v_sales, 'bookings', v_bookings, 'expenses', v_expenses);
end
$$;
