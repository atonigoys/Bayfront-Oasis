-- Bayfront Oasis · 02 · Business tables
-- Customers, catalogue, reservations, sales, payments, expenses, notifications,
-- business settings and website content.

-- ---------------------------------------------------------------------------
-- Customers
-- ---------------------------------------------------------------------------
create table public.customers (
  id uuid primary key default gen_random_uuid(),
  full_name text not null check (char_length(btrim(full_name)) between 1 and 160),
  phone text check (phone is null or char_length(phone) <= 40),
  phone_digits text generated always as (nullif(regexp_replace(coalesce(phone, ''), '\D', '', 'g'), '')) stored,
  email text check (email is null or char_length(email) <= 254),
  address text,
  notes text,
  is_sample boolean not null default false,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index customers_name_idx on public.customers (lower(full_name));
create index customers_email_idx on public.customers (lower(email)) where email is not null;
create index customers_phone_idx on public.customers (right(phone_digits, 10)) where phone_digits is not null;

-- ---------------------------------------------------------------------------
-- Events and event packages
-- ---------------------------------------------------------------------------
create table public.event_types (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text not null check (char_length(btrim(name)) between 1 and 120),
  summary text not null default '',
  description text not null default '',
  image_url text,
  min_guests integer check (min_guests is null or min_guests > 0),
  max_guests integer check (max_guests is null or max_guests > 0),
  is_published boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (min_guests is null or max_guests is null or min_guests <= max_guests)
);

create table public.event_packages (
  id uuid primary key default gen_random_uuid(),
  event_type_id uuid not null references public.event_types (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 160),
  description text not null default '',
  -- A null price is shown publicly as "Price on request".
  price numeric(12, 2) check (price is null or price >= 0),
  price_basis text not null default 'per_event' check (price_basis in ('per_event', 'per_guest')),
  min_guests integer check (min_guests is null or min_guests > 0),
  max_guests integer check (max_guests is null or max_guests > 0),
  inclusions text[] not null default '{}',
  is_active boolean not null default true,
  is_sample boolean not null default false,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (min_guests is null or max_guests is null or min_guests <= max_guests)
);

create index event_packages_type_idx on public.event_packages (event_type_id, sort_order);

-- ---------------------------------------------------------------------------
-- Restaurant catalogue
-- ---------------------------------------------------------------------------
create table public.product_categories (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 120),
  kind public.product_kind not null default 'food',
  description text not null default '',
  sort_order integer not null default 0,
  is_active boolean not null default true,
  is_sample boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.products (
  id uuid primary key default gen_random_uuid(),
  category_id uuid not null references public.product_categories (id) on delete restrict,
  name text not null check (char_length(btrim(name)) between 1 and 160),
  description text not null default '',
  price numeric(12, 2) not null check (price >= 0),
  image_url text,
  -- is_available: can be ordered today.  is_published: appears on the website menu.
  is_available boolean not null default true,
  is_published boolean not null default true,
  is_sample boolean not null default false,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index products_category_idx on public.products (category_id, sort_order);

-- ---------------------------------------------------------------------------
-- Reservations
-- ---------------------------------------------------------------------------
create table public.bookings (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique,
  customer_id uuid not null references public.customers (id) on delete restrict,
  contact_name text not null check (char_length(btrim(contact_name)) between 1 and 160),
  contact_phone text not null check (char_length(btrim(contact_phone)) between 5 and 40),
  contact_email text check (contact_email is null or char_length(contact_email) <= 254),
  reservation_type public.reservation_type not null,
  event_type_id uuid references public.event_types (id) on delete set null,
  package_id uuid references public.event_packages (id) on delete set null,
  event_date date not null,
  start_time time not null,
  end_time time,
  guest_count integer not null check (guest_count between 1 and 5000),
  status public.booking_status not null default 'pending',
  special_requests text,
  internal_notes text,
  -- The agreed price for the reservation. Null until a quote is set.
  quoted_total numeric(12, 2) check (quoted_total is null or quoted_total >= 0),
  deposit_required numeric(12, 2) not null default 0 check (deposit_required >= 0),
  -- Net payments received against this reservation (payments less refunds). Maintained by triggers.
  amount_paid numeric(12, 2) not null default 0,
  source public.booking_source not null default 'staff',
  -- Set when the reservation has been converted into a sales transaction.
  sale_id uuid unique,
  cancelled_reason text,
  is_sample boolean not null default false,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index bookings_date_idx on public.bookings (event_date, start_time);
create index bookings_status_idx on public.bookings (status, event_date);
create index bookings_customer_idx on public.bookings (customer_id);
create index bookings_event_type_idx on public.bookings (event_type_id);
create index bookings_package_idx on public.bookings (package_id);

-- A dated, append-only history of everything that happened to a reservation.
create table public.booking_events (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings (id) on delete cascade,
  type text not null check (type in ('created', 'status', 'updated', 'payment', 'refund', 'payment_voided', 'note', 'converted')),
  description text not null check (char_length(btrim(description)) between 1 and 2000),
  meta jsonb not null default '{}',
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

create index booking_events_booking_idx on public.booking_events (booking_id, created_at);

-- ---------------------------------------------------------------------------
-- Sales transactions
-- ---------------------------------------------------------------------------
create table public.sales (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique,
  customer_id uuid references public.customers (id) on delete restrict,
  booking_id uuid references public.bookings (id) on delete restrict,
  category public.sale_category not null default 'restaurant',
  sale_date date not null default public.business_today(),
  -- Derived from the line items by trigger.
  subtotal numeric(12, 2) not null default 0 check (subtotal >= 0),
  discount_type public.discount_type not null default 'none',
  discount_value numeric(12, 2) not null default 0 check (discount_value >= 0),
  discount_amount numeric(12, 2) not null default 0 check (discount_amount >= 0),
  total numeric(12, 2) not null default 0 check (total >= 0),
  -- Derived from the payments ledger by trigger.
  amount_paid numeric(12, 2) not null default 0 check (amount_paid >= 0),
  amount_refunded numeric(12, 2) not null default 0 check (amount_refunded >= 0),
  payment_status public.payment_status not null default 'unpaid',
  balance_due numeric(12, 2) generated always as (
    case
      when voided_at is not null or payment_status = 'refunded' then 0
      else greatest(total - amount_paid, 0)
    end
  ) stored,
  notes text,
  voided_at timestamptz,
  voided_by uuid references public.profiles (id) on delete set null,
  void_reason text,
  is_sample boolean not null default false,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (discount_type <> 'percent' or discount_value <= 100),
  check (voided_at is null or char_length(btrim(coalesce(void_reason, ''))) > 0)
);

-- One live transaction per reservation: this is what prevents double conversion.
create unique index sales_booking_unique on public.sales (booking_id) where booking_id is not null and voided_at is null;
create index sales_date_idx on public.sales (sale_date desc, created_at desc);
create index sales_customer_idx on public.sales (customer_id);
create index sales_status_idx on public.sales (payment_status) where voided_at is null;
create index sales_category_idx on public.sales (category, sale_date);

alter table public.bookings
  add constraint bookings_sale_id_fkey foreign key (sale_id) references public.sales (id) on delete set null;

create table public.sale_items (
  id uuid primary key default gen_random_uuid(),
  sale_id uuid not null references public.sales (id) on delete cascade,
  product_id uuid references public.products (id) on delete set null,
  package_id uuid references public.event_packages (id) on delete set null,
  -- Name as sold. Kept even if the product is later renamed or removed.
  description text not null check (char_length(btrim(description)) between 1 and 300),
  quantity numeric(10, 2) not null check (quantity > 0),
  unit_price numeric(12, 2) not null check (unit_price >= 0),
  line_total numeric(12, 2) generated always as (round(quantity * unit_price, 2)) stored,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create index sale_items_sale_idx on public.sale_items (sale_id, sort_order);
create index sale_items_product_idx on public.sale_items (product_id);
create index sale_items_package_idx on public.sale_items (package_id);

-- ---------------------------------------------------------------------------
-- Payments ledger
-- Every peso received or returned is one row here, and is counted exactly once.
-- A deposit is a payment attached to a reservation; when the reservation is
-- converted the same rows are attached to the sale rather than copied.
-- ---------------------------------------------------------------------------
create table public.payments (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique,
  sale_id uuid references public.sales (id) on delete restrict,
  booking_id uuid references public.bookings (id) on delete restrict,
  kind public.payment_kind not null default 'payment',
  method public.payment_method not null,
  amount numeric(12, 2) not null check (amount > 0),
  reference_no text check (reference_no is null or char_length(reference_no) <= 120),
  paid_at timestamptz not null default now(),
  payment_date date generated always as ((paid_at at time zone 'Asia/Manila')::date) stored,
  notes text,
  received_by uuid references public.profiles (id) on delete set null,
  voided_at timestamptz,
  voided_by uuid references public.profiles (id) on delete set null,
  void_reason text,
  is_sample boolean not null default false,
  created_at timestamptz not null default now(),
  check (sale_id is not null or booking_id is not null),
  check (voided_at is null or char_length(btrim(coalesce(void_reason, ''))) > 0)
);

create index payments_sale_idx on public.payments (sale_id);
create index payments_booking_idx on public.payments (booking_id);
create index payments_date_idx on public.payments (payment_date desc);

-- ---------------------------------------------------------------------------
-- Expenses
-- ---------------------------------------------------------------------------
create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  expense_date date not null default public.business_today(),
  category public.expense_category not null,
  description text not null check (char_length(btrim(description)) between 1 and 300),
  payee text,
  amount numeric(12, 2) not null check (amount > 0),
  payment_method public.payment_method not null default 'cash',
  reference_no text,
  -- Path of the supporting document in the private "receipts" bucket.
  receipt_path text,
  receipt_name text,
  notes text,
  is_sample boolean not null default false,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index expenses_date_idx on public.expenses (expense_date desc);
create index expenses_category_idx on public.expenses (category, expense_date);

-- ---------------------------------------------------------------------------
-- Notifications (shared staff inbox)
-- ---------------------------------------------------------------------------
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  type text not null check (type in ('booking_request', 'payment', 'system')),
  title text not null,
  body text,
  link text,
  audience text not null default 'staff' check (audience in ('staff', 'admin')),
  read_at timestamptz,
  read_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

create index notifications_unread_idx on public.notifications (created_at desc) where read_at is null;

-- ---------------------------------------------------------------------------
-- Business settings (single row) and website content
-- ---------------------------------------------------------------------------
create table public.business_settings (
  id smallint primary key default 1 check (id = 1),
  business_name text not null default 'Bayfront Oasis',
  legal_name text not null default 'Bayfront-Oasis Events Place & Resto Bar',
  logo_url text,
  address text,
  phone text,
  email text,
  facebook_url text,
  instagram_url text,
  map_url text,
  -- [{ "label": "Monday to Friday", "hours": "11:00 AM – 10:00 PM" }]
  opening_hours jsonb not null default '[]',
  tin text,
  receipt_footer text,
  reservations_enabled boolean not null default true,
  reservation_notice text,
  sample_data_loaded boolean not null default false,
  updated_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now()
);

create table public.site_content (
  key text primary key check (key ~ '^[a-z0-9_]+$'),
  content jsonb not null default '{}',
  updated_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now()
);

create table public.gallery_images (
  id uuid primary key default gen_random_uuid(),
  image_url text not null,
  caption text not null default '',
  category public.gallery_category not null default 'venue',
  width integer,
  height integer,
  is_published boolean not null default true,
  is_sample boolean not null default false,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index gallery_images_order_idx on public.gallery_images (sort_order, created_at);

create table public.testimonials (
  id uuid primary key default gen_random_uuid(),
  author_name text not null check (char_length(btrim(author_name)) between 1 and 120),
  author_detail text not null default '',
  quote text not null check (char_length(btrim(quote)) between 1 and 1200),
  is_published boolean not null default true,
  is_sample boolean not null default false,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 1 and 160),
  body text not null default '',
  link_url text,
  link_label text,
  starts_on date,
  ends_on date,
  is_published boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (starts_on is null or ends_on is null or starts_on <= ends_on)
);

-- ---------------------------------------------------------------------------
-- Housekeeping triggers: updated_at and the audit trail
-- ---------------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array[
    'customers', 'event_types', 'event_packages', 'product_categories', 'products',
    'bookings', 'sales', 'expenses', 'business_settings', 'site_content',
    'gallery_images', 'testimonials', 'announcements'
  ] loop
    execute format(
      'create trigger %I before update on public.%I for each row execute function private.set_updated_at()',
      t || '_set_updated_at', t
    );
  end loop;

  foreach t in array array[
    'customers', 'event_types', 'event_packages', 'product_categories', 'products',
    'bookings', 'sales', 'sale_items', 'payments', 'expenses', 'business_settings',
    'gallery_images', 'testimonials', 'announcements'
  ] loop
    execute format(
      'create trigger %I after insert or update or delete on public.%I for each row execute function private.audit_row()',
      t || '_audit', t
    );
  end loop;
end
$$;

-- site_content is keyed by "key" rather than "id", so it has its own small audit trigger.
create or replace function private.audit_site_content()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := private.actor_id();
  v_actor_name text;
begin
  if tg_op = 'UPDATE' and new.content is not distinct from old.content then
    return new;
  end if;
  if v_actor is not null then
    select p.full_name into v_actor_name from public.profiles p where p.id = v_actor;
  end if;
  insert into public.audit_logs (actor_id, actor_name, action, table_name, record_id, record_label, changed_fields, old_data, new_data)
  values (
    v_actor, v_actor_name, lower(tg_op), 'site_content',
    coalesce(new.key, old.key), coalesce(new.key, old.key),
    case when tg_op = 'UPDATE' then array['content'] end,
    case when tg_op <> 'INSERT' then jsonb_build_object('content', old.content) end,
    case when tg_op <> 'DELETE' then jsonb_build_object('content', new.content) end
  );
  return coalesce(new, old);
end
$$;

create trigger site_content_audit
  after insert or update or delete on public.site_content
  for each row execute function private.audit_site_content();
