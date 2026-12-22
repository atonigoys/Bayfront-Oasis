-- Bayfront Oasis · 06 · Access control
--
-- Three kinds of caller reach this database:
--   visitors        (role anon)           read published website content, send a reservation request
--   staff           (authenticated)       reservations, sales, customers, restaurant operations
--   administrators  (authenticated)       everything, including finances, staff and settings
--
-- Privileges are granted explicitly and narrowly; row level security then
-- decides which rows each caller may see or change. Sales, line items and
-- payments have no direct write access at all: they change only through the
-- functions in 03_business_logic, which validate, total and record every entry.

-- Start from nothing.
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke all on all functions in schema public from public, anon, authenticated;
revoke all on all functions in schema private from public, anon, authenticated;

alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke execute on functions from anon, authenticated;

grant usage on schema public to anon, authenticated, service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant all on all sequences in schema private to service_role;
grant execute on all functions in schema public to service_role;
grant execute on all functions in schema private to service_role;

-- Policy helpers must be callable by the roles whose policies use them.
grant execute on function private.is_staff() to anon, authenticated;
grant execute on function private.is_admin() to anon, authenticated;
grant execute on function private.actor_id() to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Functions exposed through the API
-- ---------------------------------------------------------------------------
grant execute on function public.business_today() to anon, authenticated;
grant execute on function public.setup_required() to anon, authenticated;
grant execute on function public.create_booking_request(text, text, text, public.reservation_type, date, time, integer, uuid, uuid, text) to anon, authenticated;
grant execute on function public.get_booking_status(text, text) to anon, authenticated;

grant execute on function public.save_sale(uuid, uuid, public.sale_category, date, public.discount_type, numeric, text, jsonb) to authenticated;
grant execute on function public.record_payment(uuid, uuid, numeric, public.payment_method, text, timestamptz, text) to authenticated;
grant execute on function public.record_refund(uuid, uuid, numeric, public.payment_method, text, text) to authenticated;
grant execute on function public.void_payment(uuid, text) to authenticated;
grant execute on function public.void_sale(uuid, text) to authenticated;
grant execute on function public.convert_booking_to_sale(uuid) to authenticated;

grant execute on function public.report_summary(date, date, date, date) to authenticated;
grant execute on function public.dashboard_overview() to authenticated;
grant execute on function public.report_revenue_series(date, date, text, public.sale_category) to authenticated;
grant execute on function public.report_payment_methods(date, date) to authenticated;
grant execute on function public.report_top_products(date, date, integer) to authenticated;
grant execute on function public.report_menu_categories(date, date) to authenticated;
grant execute on function public.report_expense_categories(date, date) to authenticated;
grant execute on function public.report_customers(date, date, integer) to authenticated;
grant execute on function public.load_sample_data() to authenticated;
grant execute on function public.clear_sample_data() to authenticated;

-- ---------------------------------------------------------------------------
-- Row level security on every table
-- ---------------------------------------------------------------------------
alter table public.roles enable row level security;
alter table public.profiles enable row level security;
alter table public.audit_logs enable row level security;
alter table public.customers enable row level security;
alter table public.event_types enable row level security;
alter table public.event_packages enable row level security;
alter table public.product_categories enable row level security;
alter table public.products enable row level security;
alter table public.bookings enable row level security;
alter table public.booking_events enable row level security;
alter table public.sales enable row level security;
alter table public.sale_items enable row level security;
alter table public.payments enable row level security;
alter table public.expenses enable row level security;
alter table public.notifications enable row level security;
alter table public.business_settings enable row level security;
alter table public.site_content enable row level security;
alter table public.gallery_images enable row level security;
alter table public.testimonials enable row level security;
alter table public.announcements enable row level security;

-- Roles and profiles --------------------------------------------------------
grant select on public.roles to authenticated;
create policy "Staff can read roles" on public.roles
  for select to authenticated using ((select private.is_staff()));

grant select on public.profiles to authenticated;
grant update (full_name, role, is_active, last_seen_at) on public.profiles to authenticated;

create policy "Staff read the team; anyone reads their own profile" on public.profiles
  for select to authenticated
  using ((select private.is_staff()) or id = (select auth.uid()));

create policy "Administrators manage profiles; staff edit their own" on public.profiles
  for update to authenticated
  using ((select private.is_admin()) or id = (select auth.uid()))
  with check ((select private.is_admin()) or id = (select auth.uid()));

-- Audit trail: read-only, administrators only --------------------------------
grant select on public.audit_logs to authenticated;
create policy "Administrators read the audit trail" on public.audit_logs
  for select to authenticated using ((select private.is_admin()));

-- Customers ------------------------------------------------------------------
grant select, delete on public.customers to authenticated;
grant insert (full_name, phone, email, address, notes) on public.customers to authenticated;
grant update (full_name, phone, email, address, notes) on public.customers to authenticated;

create policy "Staff read customers" on public.customers
  for select to authenticated using ((select private.is_staff()));
create policy "Staff add customers" on public.customers
  for insert to authenticated with check ((select private.is_staff()));
create policy "Staff update customers" on public.customers
  for update to authenticated using ((select private.is_staff())) with check ((select private.is_staff()));
create policy "Administrators delete customers" on public.customers
  for delete to authenticated using ((select private.is_admin()));

-- Event types and packages ----------------------------------------------------
grant select on public.event_types to anon, authenticated;
grant insert, update, delete on public.event_types to authenticated;

create policy "Published event types are public" on public.event_types
  for select to anon, authenticated
  using (is_published or (select private.is_staff()));
create policy "Administrators add event types" on public.event_types
  for insert to authenticated with check ((select private.is_admin()));
create policy "Administrators update event types" on public.event_types
  for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
create policy "Administrators delete event types" on public.event_types
  for delete to authenticated using ((select private.is_admin()));

grant select on public.event_packages to anon, authenticated;
grant insert, update, delete on public.event_packages to authenticated;

create policy "Active packages are public" on public.event_packages
  for select to anon, authenticated
  using (
    (select private.is_staff())
    or (
      is_active and not is_sample
      and exists (select 1 from public.event_types t where t.id = event_type_id and t.is_published)
    )
  );
create policy "Administrators add packages" on public.event_packages
  for insert to authenticated with check ((select private.is_admin()));
create policy "Administrators update packages" on public.event_packages
  for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
create policy "Administrators delete packages" on public.event_packages
  for delete to authenticated using ((select private.is_admin()));

-- Menu ------------------------------------------------------------------------
grant select on public.product_categories to anon, authenticated;
grant insert, update, delete on public.product_categories to authenticated;

create policy "Active menu categories are public" on public.product_categories
  for select to anon, authenticated
  using ((is_active and not is_sample) or (select private.is_staff()));
create policy "Staff add menu categories" on public.product_categories
  for insert to authenticated with check ((select private.is_staff()));
create policy "Staff update menu categories" on public.product_categories
  for update to authenticated using ((select private.is_staff())) with check ((select private.is_staff()));
create policy "Administrators delete menu categories" on public.product_categories
  for delete to authenticated using ((select private.is_admin()));

grant select on public.products to anon, authenticated;
grant insert, update, delete on public.products to authenticated;

create policy "Published menu items are public" on public.products
  for select to anon, authenticated
  using ((is_published and not is_sample) or (select private.is_staff()));
create policy "Staff add menu items" on public.products
  for insert to authenticated with check ((select private.is_staff()));
create policy "Staff update menu items" on public.products
  for update to authenticated using ((select private.is_staff())) with check ((select private.is_staff()));
create policy "Administrators delete menu items" on public.products
  for delete to authenticated using ((select private.is_admin()));

-- Reservations ------------------------------------------------------------------
grant select, delete on public.bookings to authenticated;
grant insert (
  customer_id, contact_name, contact_phone, contact_email, reservation_type, event_type_id, package_id,
  event_date, start_time, end_time, guest_count, status, special_requests, internal_notes,
  quoted_total, deposit_required, source, cancelled_reason
) on public.bookings to authenticated;
grant update (
  customer_id, contact_name, contact_phone, contact_email, reservation_type, event_type_id, package_id,
  event_date, start_time, end_time, guest_count, status, special_requests, internal_notes,
  quoted_total, deposit_required, source, cancelled_reason
) on public.bookings to authenticated;

create policy "Staff read reservations" on public.bookings
  for select to authenticated using ((select private.is_staff()));
create policy "Staff add reservations" on public.bookings
  for insert to authenticated with check ((select private.is_staff()));
create policy "Staff update reservations" on public.bookings
  for update to authenticated using ((select private.is_staff())) with check ((select private.is_staff()));
create policy "Administrators delete reservations" on public.bookings
  for delete to authenticated using ((select private.is_admin()));

grant select on public.booking_events to authenticated;
grant insert (booking_id, type, description) on public.booking_events to authenticated;

create policy "Staff read reservation history" on public.booking_events
  for select to authenticated using ((select private.is_staff()));
create policy "Staff add notes to a reservation" on public.booking_events
  for insert to authenticated with check ((select private.is_staff()) and type = 'note');

-- Sales, line items and payments: read-only here, written through functions ----
grant select on public.sales to authenticated;
grant select on public.sale_items to authenticated;
grant select on public.payments to authenticated;

create policy "Staff read sales" on public.sales
  for select to authenticated using ((select private.is_staff()));
create policy "Staff read sale items" on public.sale_items
  for select to authenticated using ((select private.is_staff()));
create policy "Staff read payments" on public.payments
  for select to authenticated using ((select private.is_staff()));

-- Expenses: administrators only ----------------------------------------------------
grant select, delete on public.expenses to authenticated;
grant insert (expense_date, category, description, payee, amount, payment_method, reference_no, receipt_path, receipt_name, notes)
  on public.expenses to authenticated;
grant update (expense_date, category, description, payee, amount, payment_method, reference_no, receipt_path, receipt_name, notes)
  on public.expenses to authenticated;

create policy "Administrators read expenses" on public.expenses
  for select to authenticated using ((select private.is_admin()));
create policy "Administrators add expenses" on public.expenses
  for insert to authenticated with check ((select private.is_admin()));
create policy "Administrators update expenses" on public.expenses
  for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
create policy "Administrators delete expenses" on public.expenses
  for delete to authenticated using ((select private.is_admin()));

-- Notifications ------------------------------------------------------------------------
grant select on public.notifications to authenticated;
grant update (read_at, read_by) on public.notifications to authenticated;

create policy "Staff read notifications" on public.notifications
  for select to authenticated
  using ((select private.is_admin()) or (audience = 'staff' and (select private.is_staff())));
create policy "Staff mark notifications as read" on public.notifications
  for update to authenticated
  using ((select private.is_admin()) or (audience = 'staff' and (select private.is_staff())))
  with check ((select private.is_admin()) or (audience = 'staff' and (select private.is_staff())));

-- Business settings and website content ------------------------------------------------
grant select on public.business_settings to anon, authenticated;
grant update (
  business_name, legal_name, logo_url, address, phone, email, facebook_url, instagram_url, map_url,
  opening_hours, tin, receipt_footer, reservations_enabled, reservation_notice
) on public.business_settings to authenticated;

create policy "Business details are public" on public.business_settings
  for select to anon, authenticated using (true);
create policy "Administrators update business details" on public.business_settings
  for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));

grant select on public.site_content to anon, authenticated;
grant insert (key, content) on public.site_content to authenticated;
-- "key" is included so the dashboard can save with an upsert (insert … on conflict (key) do update).
grant update (key, content) on public.site_content to authenticated;

create policy "Website content is public" on public.site_content
  for select to anon, authenticated using (true);
create policy "Administrators add website content" on public.site_content
  for insert to authenticated with check ((select private.is_admin()));
create policy "Administrators update website content" on public.site_content
  for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));

grant select on public.gallery_images to anon, authenticated;
grant insert, update, delete on public.gallery_images to authenticated;

create policy "Published gallery images are public" on public.gallery_images
  for select to anon, authenticated
  using ((is_published and not is_sample) or (select private.is_staff()));
create policy "Administrators add gallery images" on public.gallery_images
  for insert to authenticated with check ((select private.is_admin()));
create policy "Administrators update gallery images" on public.gallery_images
  for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
create policy "Administrators delete gallery images" on public.gallery_images
  for delete to authenticated using ((select private.is_admin()));

grant select on public.testimonials to anon, authenticated;
grant insert, update, delete on public.testimonials to authenticated;

create policy "Published testimonials are public" on public.testimonials
  for select to anon, authenticated
  using ((is_published and not is_sample) or (select private.is_staff()));
create policy "Administrators add testimonials" on public.testimonials
  for insert to authenticated with check ((select private.is_admin()));
create policy "Administrators update testimonials" on public.testimonials
  for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
create policy "Administrators delete testimonials" on public.testimonials
  for delete to authenticated using ((select private.is_admin()));

grant select on public.announcements to anon, authenticated;
grant insert, update, delete on public.announcements to authenticated;

create policy "Current announcements are public" on public.announcements
  for select to anon, authenticated
  using (
    (select private.is_staff())
    or (
      is_published
      and (starts_on is null or starts_on <= (select public.business_today()))
      and (ends_on is null or ends_on >= (select public.business_today()))
    )
  );
create policy "Administrators add announcements" on public.announcements
  for insert to authenticated with check ((select private.is_admin()));
create policy "Administrators update announcements" on public.announcements
  for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
create policy "Administrators delete announcements" on public.announcements
  for delete to authenticated using ((select private.is_admin()));

-- Customer summary view (runs with the caller's rights, so the policies above apply)
grant select on public.customer_summaries to authenticated;

-- ---------------------------------------------------------------------------
-- File storage
--   media     public bucket for website and menu images
--   receipts  private bucket for expense documents
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('media', 'media', true, 8388608, array['image/jpeg', 'image/png', 'image/webp', 'image/avif']),
  ('receipts', 'receipts', false, 10485760, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Public images are served by URL; no listing policy is granted to visitors.
create policy "Staff read media files" on storage.objects
  for select to authenticated
  using (bucket_id = 'media' and (select private.is_staff()));
create policy "Staff upload media files" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'media' and (select private.is_staff()));
create policy "Staff replace media files" on storage.objects
  for update to authenticated
  using (bucket_id = 'media' and (select private.is_staff()))
  with check (bucket_id = 'media' and (select private.is_staff()));
create policy "Staff delete media files" on storage.objects
  for delete to authenticated
  using (bucket_id = 'media' and (select private.is_staff()));

create policy "Administrators read expense documents" on storage.objects
  for select to authenticated
  using (bucket_id = 'receipts' and (select private.is_admin()));
create policy "Administrators upload expense documents" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'receipts' and (select private.is_admin()));
create policy "Administrators delete expense documents" on storage.objects
  for delete to authenticated
  using (bucket_id = 'receipts' and (select private.is_admin()));
