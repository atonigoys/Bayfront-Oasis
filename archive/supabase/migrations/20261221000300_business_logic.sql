-- Bayfront Oasis · 03 · Business logic
-- Reference numbers, derived totals, the reservation timeline, and the
-- functions through which every financial record is written.

create sequence private.sale_ref_seq;
create sequence private.payment_ref_seq;

-- TXN-261221-00042: the transaction date, then a running number that never repeats.
create or replace function private.next_sale_reference(p_date date)
returns text
language sql
volatile
set search_path = ''
as $$
  select 'TXN-' || to_char(coalesce(p_date, public.business_today()), 'YYMMDD') || '-' || lpad(nextval('private.sale_ref_seq')::text, 5, '0')
$$;

create or replace function private.next_payment_reference(p_date date)
returns text
language sql
volatile
set search_path = ''
as $$
  select 'PMT-' || to_char(coalesce(p_date, public.business_today()), 'YYMMDD') || '-' || lpad(nextval('private.payment_ref_seq')::text, 5, '0')
$$;

-- Reservation references are short, unambiguous and not sequential: RSV-7K3M9Q.
create or replace function private.new_booking_reference()
returns text
language plpgsql
volatile
set search_path = ''
as $$
declare
  c_alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_hex text;
  v_ref text;
begin
  loop
    v_hex := replace(gen_random_uuid()::text, '-', '');
    v_ref := 'RSV-';
    for i in 0..5 loop
      v_ref := v_ref || substr(c_alphabet, 1 + (('x' || substr(v_hex, 1 + i * 2, 2))::bit(8)::int % 32), 1);
    end loop;
    exit when not exists (select 1 from public.bookings b where b.reference = v_ref);
  end loop;
  return v_ref;
end
$$;

-- ---------------------------------------------------------------------------
-- Reservations: reference, guard rails and timeline
-- ---------------------------------------------------------------------------
create or replace function private.bookings_before_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.reference := private.new_booking_reference();
  new.created_by := coalesce(new.created_by, private.actor_id());
  new.amount_paid := 0;
  new.sale_id := null;
  new.contact_name := btrim(new.contact_name);
  new.contact_phone := btrim(new.contact_phone);
  new.contact_email := nullif(lower(btrim(coalesce(new.contact_email, ''))), '');
  if new.reservation_type = 'dining' then
    new.event_type_id := null;
    new.package_id := null;
  end if;
  return new;
end
$$;

create trigger bookings_before_insert
  before insert on public.bookings
  for each row execute function private.bookings_before_insert();

create or replace function private.bookings_before_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.reference := old.reference;
  if new.status is distinct from old.status then
    if old.sale_id is not null and new.sale_id is not null and new.status in ('pending', 'cancelled') then
      raise exception 'This reservation already has a sales transaction. Void the transaction before changing the reservation back to % .', new.status
        using errcode = '23514';
    end if;
    if new.status <> 'cancelled' then
      new.cancelled_reason := null;
    end if;
  end if;
  if new.reservation_type = 'dining' then
    new.event_type_id := null;
    new.package_id := null;
  end if;
  return new;
end
$$;

create trigger bookings_before_update
  before update on public.bookings
  for each row execute function private.bookings_before_update();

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

  if new.event_date is distinct from old.event_date then v_changes := v_changes || 'date'; end if;
  if new.start_time is distinct from old.start_time or new.end_time is distinct from old.end_time then v_changes := v_changes || 'time'; end if;
  if new.guest_count is distinct from old.guest_count then v_changes := v_changes || 'number of guests'; end if;
  if new.reservation_type is distinct from old.reservation_type or new.event_type_id is distinct from old.event_type_id then v_changes := v_changes || 'reservation type'; end if;
  if new.package_id is distinct from old.package_id then v_changes := v_changes || 'package'; end if;
  if new.quoted_total is distinct from old.quoted_total then v_changes := v_changes || 'quoted total'; end if;
  if new.deposit_required is distinct from old.deposit_required then v_changes := v_changes || 'required deposit'; end if;
  if new.contact_name is distinct from old.contact_name or new.contact_phone is distinct from old.contact_phone
     or new.contact_email is distinct from old.contact_email then v_changes := v_changes || 'contact details'; end if;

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

create trigger bookings_after_write
  after insert or update on public.bookings
  for each row execute function private.bookings_after_write();

-- ---------------------------------------------------------------------------
-- Sales: derived totals
-- ---------------------------------------------------------------------------
create or replace function private.sales_before_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.reference := private.next_sale_reference(new.sale_date);
    new.created_by := coalesce(new.created_by, private.actor_id());
    new.subtotal := 0;
    new.amount_paid := 0;
    new.amount_refunded := 0;
  else
    new.reference := old.reference;
  end if;

  if new.discount_type = 'none' then
    new.discount_value := 0;
  end if;

  new.discount_amount := case new.discount_type
    when 'amount' then least(new.discount_value, new.subtotal)
    when 'percent' then round(new.subtotal * new.discount_value / 100, 2)
    else 0
  end;
  new.total := new.subtotal - new.discount_amount;

  new.payment_status := case
    when new.amount_refunded > 0 and new.amount_refunded >= new.amount_paid then 'refunded'
    when new.amount_paid >= new.total then 'paid'
    when new.amount_paid > 0 then 'partial'
    else 'unpaid'
  end::public.payment_status;

  return new;
end
$$;

create trigger sales_before_write
  before insert or update on public.sales
  for each row execute function private.sales_before_write();

create or replace function private.sale_items_after_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sale_id uuid;
begin
  foreach v_sale_id in array array_remove(array[
    case when tg_op <> 'DELETE' then new.sale_id end,
    case when tg_op <> 'INSERT' then old.sale_id end
  ], null) loop
    update public.sales s
       set subtotal = coalesce((select sum(i.line_total) from public.sale_items i where i.sale_id = s.id), 0)
     where s.id = v_sale_id;
  end loop;
  return coalesce(new, old);
end
$$;

create trigger sale_items_after_write
  after insert or update or delete on public.sale_items
  for each row execute function private.sale_items_after_write();

-- ---------------------------------------------------------------------------
-- Payments: reference, roll-ups and timeline entries
-- ---------------------------------------------------------------------------
create or replace function private.payments_before_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.reference := private.next_payment_reference((new.paid_at at time zone 'Asia/Manila')::date);
  new.received_by := coalesce(new.received_by, private.actor_id());
  if new.sale_id is not null and new.booking_id is null then
    select s.booking_id into new.booking_id from public.sales s where s.id = new.sale_id;
  end if;
  return new;
end
$$;

create trigger payments_before_insert
  before insert on public.payments
  for each row execute function private.payments_before_insert();

create or replace function private.recalc_payment_totals(p_sale_id uuid, p_booking_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_sale_id is not null then
    update public.sales s
       set amount_paid = coalesce((
             select sum(p.amount) from public.payments p
              where p.sale_id = s.id and p.kind = 'payment' and p.voided_at is null), 0),
           amount_refunded = coalesce((
             select sum(p.amount) from public.payments p
              where p.sale_id = s.id and p.kind = 'refund' and p.voided_at is null), 0)
     where s.id = p_sale_id;
  end if;

  if p_booking_id is not null then
    update public.bookings b
       set amount_paid = coalesce((
             select sum(case when p.kind = 'payment' then p.amount else -p.amount end)
               from public.payments p
              where p.booking_id = b.id and p.voided_at is null), 0)
     where b.id = p_booking_id;
  end if;
end
$$;

create or replace function private.payments_after_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_method text;
begin
  if tg_op <> 'INSERT' then
    perform private.recalc_payment_totals(old.sale_id, old.booking_id);
  end if;
  if tg_op <> 'DELETE' then
    if tg_op = 'INSERT' or new.sale_id is distinct from old.sale_id or new.booking_id is distinct from old.booking_id
       or new.amount is distinct from old.amount or new.voided_at is distinct from old.voided_at
       or new.kind is distinct from old.kind then
      perform private.recalc_payment_totals(new.sale_id, new.booking_id);
    end if;
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;

  v_method := case new.method
    when 'cash' then 'cash'
    when 'gcash' then 'GCash'
    when 'bank_transfer' then 'bank transfer'
    else 'other method'
  end;

  if new.booking_id is not null then
    if tg_op = 'INSERT' then
      insert into public.booking_events (booking_id, type, description, meta, created_by, created_at)
      values (
        new.booking_id,
        case when new.kind = 'refund' then 'refund' else 'payment' end,
        case when new.kind = 'refund'
          then 'Refund of ' || private.peso(new.amount) || ' issued by ' || v_method
          else 'Payment of ' || private.peso(new.amount) || ' received by ' || v_method
        end,
        jsonb_strip_nulls(jsonb_build_object(
          'payment_id', new.id, 'reference', new.reference, 'amount', new.amount,
          'method', new.method, 'reference_no', new.reference_no
        )),
        private.actor_id(),
        new.paid_at
      );
    elsif new.voided_at is not null and old.voided_at is null then
      insert into public.booking_events (booking_id, type, description, meta, created_by)
      values (
        new.booking_id,
        'payment_voided',
        initcap(new.kind::text) || ' of ' || private.peso(new.amount) || ' (' || new.reference || ') was voided: ' || new.void_reason,
        jsonb_build_object('payment_id', new.id, 'reference', new.reference, 'amount', new.amount),
        private.actor_id()
      );
    end if;
  end if;

  return new;
end
$$;

create trigger payments_after_write
  after insert or update or delete on public.payments
  for each row execute function private.payments_after_write();

-- ---------------------------------------------------------------------------
-- Writing sales: one atomic call that saves the transaction and its lines
-- ---------------------------------------------------------------------------
create or replace function public.save_sale(
  p_sale_id uuid,
  p_customer_id uuid,
  p_category public.sale_category,
  p_sale_date date,
  p_discount_type public.discount_type,
  p_discount_value numeric,
  p_notes text,
  p_items jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_existing public.sales%rowtype;
  v_id uuid;
  v_item jsonb;
  v_item_id uuid;
  v_keep uuid[] := '{}';
  v_idx integer := 0;
  v_description text;
  v_quantity numeric;
  v_unit_price numeric;
  v_total numeric;
  v_paid numeric;
begin
  if not private.is_staff() then
    raise exception 'You do not have access to record sales.' using errcode = '42501';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Add at least one item to the transaction.' using errcode = '22023';
  end if;
  if jsonb_array_length(p_items) > 200 then
    raise exception 'A transaction can have at most 200 items.' using errcode = '22023';
  end if;
  if p_sale_date is null then
    raise exception 'Choose the transaction date.' using errcode = '22023';
  end if;
  if p_sale_date > public.business_today() then
    raise exception 'The transaction date cannot be in the future.' using errcode = '22023';
  end if;
  if coalesce(p_discount_value, 0) < 0 then
    raise exception 'The discount cannot be negative.' using errcode = '22023';
  end if;
  if p_discount_type = 'percent' and coalesce(p_discount_value, 0) > 100 then
    raise exception 'A percentage discount cannot exceed 100%%.' using errcode = '22023';
  end if;

  if p_sale_id is null then
    insert into public.sales (customer_id, category, sale_date, discount_type, discount_value, notes)
    values (p_customer_id, p_category, p_sale_date, p_discount_type, coalesce(p_discount_value, 0), nullif(btrim(coalesce(p_notes, '')), ''))
    returning id into v_id;
  else
    select * into v_existing from public.sales s where s.id = p_sale_id for update;
    if not found then
      raise exception 'Transaction not found.' using errcode = 'P0002';
    end if;
    if v_existing.voided_at is not null then
      raise exception 'A voided transaction cannot be edited.' using errcode = '23514';
    end if;
    v_id := p_sale_id;
    update public.sales
       set customer_id = p_customer_id,
           category = p_category,
           sale_date = p_sale_date,
           discount_type = p_discount_type,
           discount_value = coalesce(p_discount_value, 0),
           notes = nullif(btrim(coalesce(p_notes, '')), '')
     where id = v_id;
  end if;

  for v_item in select value from jsonb_array_elements(p_items) loop
    v_idx := v_idx + 1;
    v_description := nullif(btrim(coalesce(v_item ->> 'description', '')), '');
    v_quantity := (v_item ->> 'quantity')::numeric;
    v_unit_price := (v_item ->> 'unit_price')::numeric;
    if v_description is null then
      raise exception 'Item % needs a description.', v_idx using errcode = '22023';
    end if;
    if v_quantity is null or v_quantity <= 0 then
      raise exception 'Item % needs a quantity greater than zero.', v_idx using errcode = '22023';
    end if;
    if v_unit_price is null or v_unit_price < 0 then
      raise exception 'Item % needs a price of zero or more.', v_idx using errcode = '22023';
    end if;

    v_item_id := nullif(v_item ->> 'id', '')::uuid;
    if v_item_id is not null and exists (
      select 1 from public.sale_items i where i.id = v_item_id and i.sale_id = v_id
    ) then
      update public.sale_items
         set product_id = nullif(v_item ->> 'product_id', '')::uuid,
             package_id = nullif(v_item ->> 'package_id', '')::uuid,
             description = v_description,
             quantity = round(v_quantity, 2),
             unit_price = round(v_unit_price, 2),
             sort_order = v_idx
       where id = v_item_id;
    else
      insert into public.sale_items (sale_id, product_id, package_id, description, quantity, unit_price, sort_order)
      values (
        v_id,
        nullif(v_item ->> 'product_id', '')::uuid,
        nullif(v_item ->> 'package_id', '')::uuid,
        v_description,
        round(v_quantity, 2),
        round(v_unit_price, 2),
        v_idx
      )
      returning id into v_item_id;
    end if;
    v_keep := v_keep || v_item_id;
  end loop;

  delete from public.sale_items i where i.sale_id = v_id and i.id <> all (v_keep);

  -- The line-item trigger has refreshed the subtotal, discount and total by now.
  select s.total, s.amount_paid into v_total, v_paid from public.sales s where s.id = v_id;
  if v_total < v_paid then
    raise exception 'The total (%) cannot be less than the amount already paid (%). Record a refund instead of removing paid items.',
      private.peso(v_total), private.peso(v_paid) using errcode = '23514';
  end if;

  return v_id;
end
$$;

-- ---------------------------------------------------------------------------
-- Payments and refunds
-- ---------------------------------------------------------------------------
create or replace function public.record_payment(
  p_sale_id uuid,
  p_booking_id uuid,
  p_amount numeric,
  p_method public.payment_method,
  p_reference_no text default null,
  p_paid_at timestamptz default null,
  p_notes text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sale public.sales%rowtype;
  v_booking public.bookings%rowtype;
  v_paid_at timestamptz := coalesce(p_paid_at, now());
  v_balance numeric;
  v_id uuid;
begin
  if not private.is_staff() then
    raise exception 'You do not have access to record payments.' using errcode = '42501';
  end if;
  if p_amount is null or p_amount <= 0 then
    raise exception 'Enter an amount greater than zero.' using errcode = '22023';
  end if;
  if round(p_amount, 2) <> p_amount then
    raise exception 'Amounts can have at most two decimal places.' using errcode = '22023';
  end if;
  if v_paid_at > now() + interval '5 minutes' then
    raise exception 'The payment date cannot be in the future.' using errcode = '22023';
  end if;

  if p_sale_id is not null then
    select * into v_sale from public.sales s where s.id = p_sale_id for update;
    if not found then
      raise exception 'Transaction not found.' using errcode = 'P0002';
    end if;
    if v_sale.voided_at is not null then
      raise exception 'This transaction has been voided.' using errcode = '23514';
    end if;
    v_balance := greatest(v_sale.total - v_sale.amount_paid, 0);
    if p_amount > v_balance then
      raise exception 'The amount exceeds the balance due of %.', private.peso(v_balance) using errcode = '23514';
    end if;
    insert into public.payments (sale_id, booking_id, kind, method, amount, reference_no, paid_at, notes)
    values (v_sale.id, v_sale.booking_id, 'payment', p_method, p_amount,
            nullif(btrim(coalesce(p_reference_no, '')), ''), v_paid_at, nullif(btrim(coalesce(p_notes, '')), ''))
    returning id into v_id;

  elsif p_booking_id is not null then
    select * into v_booking from public.bookings b where b.id = p_booking_id for update;
    if not found then
      raise exception 'Reservation not found.' using errcode = 'P0002';
    end if;
    if v_booking.sale_id is not null then
      raise exception 'This reservation has a sales transaction. Record the payment on the transaction instead.' using errcode = '23514';
    end if;
    if v_booking.status = 'cancelled' then
      raise exception 'Payments cannot be recorded on a cancelled reservation.' using errcode = '23514';
    end if;
    if v_booking.quoted_total is not null then
      v_balance := greatest(v_booking.quoted_total - v_booking.amount_paid, 0);
      if p_amount > v_balance then
        raise exception 'The amount exceeds the remaining balance of %.', private.peso(v_balance) using errcode = '23514';
      end if;
    end if;
    insert into public.payments (sale_id, booking_id, kind, method, amount, reference_no, paid_at, notes)
    values (null, v_booking.id, 'payment', p_method, p_amount,
            nullif(btrim(coalesce(p_reference_no, '')), ''), v_paid_at, nullif(btrim(coalesce(p_notes, '')), ''))
    returning id into v_id;

  else
    raise exception 'Choose a transaction or reservation for this payment.' using errcode = '22023';
  end if;

  return v_id;
end
$$;

create or replace function public.record_refund(
  p_sale_id uuid,
  p_booking_id uuid,
  p_amount numeric,
  p_method public.payment_method,
  p_reason text,
  p_reference_no text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sale public.sales%rowtype;
  v_booking public.bookings%rowtype;
  v_refundable numeric;
  v_id uuid;
begin
  if not private.is_admin() then
    raise exception 'Only an administrator can issue refunds.' using errcode = '42501';
  end if;
  if p_amount is null or p_amount <= 0 then
    raise exception 'Enter an amount greater than zero.' using errcode = '22023';
  end if;
  if round(p_amount, 2) <> p_amount then
    raise exception 'Amounts can have at most two decimal places.' using errcode = '22023';
  end if;
  if nullif(btrim(coalesce(p_reason, '')), '') is null then
    raise exception 'Give a reason for the refund.' using errcode = '22023';
  end if;

  if p_sale_id is not null then
    select * into v_sale from public.sales s where s.id = p_sale_id for update;
    if not found then
      raise exception 'Transaction not found.' using errcode = 'P0002';
    end if;
    v_refundable := v_sale.amount_paid - v_sale.amount_refunded;
    if p_amount > v_refundable then
      raise exception 'Only % has been collected and not yet refunded on this transaction.', private.peso(greatest(v_refundable, 0)) using errcode = '23514';
    end if;
    insert into public.payments (sale_id, booking_id, kind, method, amount, reference_no, notes)
    values (v_sale.id, v_sale.booking_id, 'refund', p_method, p_amount, nullif(btrim(coalesce(p_reference_no, '')), ''), btrim(p_reason))
    returning id into v_id;

  elsif p_booking_id is not null then
    select * into v_booking from public.bookings b where b.id = p_booking_id for update;
    if not found then
      raise exception 'Reservation not found.' using errcode = 'P0002';
    end if;
    if v_booking.sale_id is not null then
      raise exception 'This reservation has a sales transaction. Issue the refund on the transaction instead.' using errcode = '23514';
    end if;
    if p_amount > v_booking.amount_paid then
      raise exception 'Only % has been collected and not yet refunded on this reservation.', private.peso(greatest(v_booking.amount_paid, 0)) using errcode = '23514';
    end if;
    insert into public.payments (sale_id, booking_id, kind, method, amount, reference_no, notes)
    values (null, v_booking.id, 'refund', p_method, p_amount, nullif(btrim(coalesce(p_reference_no, '')), ''), btrim(p_reason))
    returning id into v_id;

  else
    raise exception 'Choose a transaction or reservation for this refund.' using errcode = '22023';
  end if;

  return v_id;
end
$$;

-- Corrects a mistaken entry. The row is kept and marked void so the history stays complete.
create or replace function public.void_payment(p_payment_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_payment public.payments%rowtype;
  v_paid numeric;
  v_refunded numeric;
begin
  if not private.is_admin() then
    raise exception 'Only an administrator can void a payment.' using errcode = '42501';
  end if;
  if nullif(btrim(coalesce(p_reason, '')), '') is null then
    raise exception 'Give a reason for voiding this entry.' using errcode = '22023';
  end if;

  select * into v_payment from public.payments p where p.id = p_payment_id for update;
  if not found then
    raise exception 'Payment not found.' using errcode = 'P0002';
  end if;
  if v_payment.voided_at is not null then
    raise exception 'This entry has already been voided.' using errcode = '23514';
  end if;

  if v_payment.kind = 'payment' then
    select coalesce(sum(p.amount) filter (where p.kind = 'payment'), 0),
           coalesce(sum(p.amount) filter (where p.kind = 'refund'), 0)
      into v_paid, v_refunded
      from public.payments p
     where p.voided_at is null
       and ((v_payment.sale_id is not null and p.sale_id = v_payment.sale_id)
         or (v_payment.sale_id is null and p.booking_id = v_payment.booking_id and p.sale_id is null));
    if v_paid - v_payment.amount < v_refunded then
      raise exception 'This payment has already been refunded in part or in full. Void the refund first.' using errcode = '23514';
    end if;
  end if;

  update public.payments
     set voided_at = now(), voided_by = private.actor_id(), void_reason = btrim(p_reason)
   where id = p_payment_id;
end
$$;

create or replace function public.void_sale(p_sale_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sale public.sales%rowtype;
begin
  if not private.is_admin() then
    raise exception 'Only an administrator can void a transaction.' using errcode = '42501';
  end if;
  if nullif(btrim(coalesce(p_reason, '')), '') is null then
    raise exception 'Give a reason for voiding this transaction.' using errcode = '22023';
  end if;

  select * into v_sale from public.sales s where s.id = p_sale_id for update;
  if not found then
    raise exception 'Transaction not found.' using errcode = 'P0002';
  end if;
  if v_sale.voided_at is not null then
    raise exception 'This transaction has already been voided.' using errcode = '23514';
  end if;
  if v_sale.amount_paid - v_sale.amount_refunded > 0 then
    raise exception 'This transaction still holds % in payments. Refund or void them before voiding the transaction.',
      private.peso(v_sale.amount_paid - v_sale.amount_refunded) using errcode = '23514';
  end if;

  update public.sales
     set voided_at = now(), voided_by = private.actor_id(), void_reason = btrim(p_reason)
   where id = p_sale_id;

  if v_sale.booking_id is not null then
    update public.bookings set sale_id = null where id = v_sale.booking_id and sale_id = p_sale_id;
    insert into public.booking_events (booking_id, type, description, meta, created_by)
    values (v_sale.booking_id, 'updated', 'Sales transaction ' || v_sale.reference || ' was voided: ' || btrim(p_reason),
            jsonb_build_object('sale_id', v_sale.id, 'reference', v_sale.reference), private.actor_id());
  end if;
end
$$;

-- ---------------------------------------------------------------------------
-- Converting a confirmed reservation into a sales transaction.
-- Deposits already received are attached to the new sale, never copied, so
-- no peso is counted twice.
-- ---------------------------------------------------------------------------
create or replace function public.convert_booking_to_sale(p_booking_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_booking public.bookings%rowtype;
  v_package public.event_packages%rowtype;
  v_event_name text;
  v_sale_id uuid;
  v_sale_ref text;
  v_label text;
  v_qty numeric := 1;
  v_price numeric;
begin
  if not private.is_admin() then
    raise exception 'Only an administrator can convert a reservation into a sales transaction.' using errcode = '42501';
  end if;

  select * into v_booking from public.bookings b where b.id = p_booking_id for update;
  if not found then
    raise exception 'Reservation not found.' using errcode = 'P0002';
  end if;
  if v_booking.sale_id is not null then
    raise exception 'This reservation has already been converted into a sales transaction.' using errcode = '23505';
  end if;
  if v_booking.status not in ('confirmed', 'completed') then
    raise exception 'Only confirmed or completed reservations can be converted.' using errcode = '23514';
  end if;

  if v_booking.package_id is not null then
    select * into v_package from public.event_packages p where p.id = v_booking.package_id;
  end if;
  if v_booking.event_type_id is not null then
    select t.name into v_event_name from public.event_types t where t.id = v_booking.event_type_id;
  end if;

  v_label := coalesce(
    case when v_package.id is not null then v_package.name || coalesce(' · ' || v_event_name, '') end,
    v_event_name,
    case when v_booking.reservation_type = 'dining' then 'Dining reservation' else 'Event reservation' end
  ) || ' (' || v_booking.reference || ')';

  if v_booking.quoted_total is not null then
    v_price := v_booking.quoted_total;
  elsif v_package.id is not null and v_package.price is not null then
    v_price := v_package.price;
    if v_package.price_basis = 'per_guest' then
      v_qty := v_booking.guest_count;
    end if;
  end if;

  insert into public.sales (customer_id, booking_id, category, sale_date, notes, is_sample)
  values (
    v_booking.customer_id,
    v_booking.id,
    case when v_booking.reservation_type = 'event' then 'event' else 'restaurant' end::public.sale_category,
    least(v_booking.event_date, public.business_today()),
    'Converted from reservation ' || v_booking.reference,
    v_booking.is_sample
  )
  returning id, reference into v_sale_id, v_sale_ref;

  if v_price is not null then
    insert into public.sale_items (sale_id, package_id, description, quantity, unit_price, sort_order)
    values (v_sale_id, v_package.id, v_label, v_qty, v_price, 1);
  end if;

  -- Attach the existing deposit rows to the sale.
  update public.payments set sale_id = v_sale_id
   where booking_id = v_booking.id and sale_id is null;

  update public.bookings set sale_id = v_sale_id where id = v_booking.id;

  insert into public.booking_events (booking_id, type, description, meta, created_by)
  values (v_booking.id, 'converted', 'Converted into sales transaction ' || v_sale_ref,
          jsonb_build_object('sale_id', v_sale_id, 'reference', v_sale_ref), private.actor_id());

  return v_sale_id;
end
$$;

-- ---------------------------------------------------------------------------
-- Public website: reservation requests and status lookup
-- ---------------------------------------------------------------------------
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

-- Guests look up a reservation with its reference plus the email or phone they booked with.
create or replace function public.get_booking_status(p_reference text, p_contact text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_ref text := upper(btrim(coalesce(p_reference, '')));
  v_contact text := lower(btrim(coalesce(p_contact, '')));
  v_digits text := regexp_replace(coalesce(p_contact, ''), '\D', '', 'g');
  v_booking public.bookings%rowtype;
  v_sale public.sales%rowtype;
  v_total numeric;
  v_paid numeric;
begin
  if v_ref = '' or v_contact = '' then
    return null;
  end if;
  if v_ref !~ '^RSV-' then
    v_ref := 'RSV-' || v_ref;
  end if;

  select * into v_booking
    from public.bookings b
   where b.reference = v_ref
     and not b.is_sample
     and (lower(b.contact_email) = v_contact
       or (char_length(v_digits) >= 7
           and right(regexp_replace(b.contact_phone, '\D', '', 'g'), 10) = right(v_digits, 10)));
  if not found then
    return null;
  end if;

  if v_booking.sale_id is not null then
    select * into v_sale from public.sales s where s.id = v_booking.sale_id;
    v_total := v_sale.total;
    v_paid := v_sale.amount_paid - v_sale.amount_refunded;
  else
    v_total := v_booking.quoted_total;
    v_paid := v_booking.amount_paid;
  end if;

  return jsonb_build_object(
    'reference', v_booking.reference,
    'status', v_booking.status,
    'reservation_type', v_booking.reservation_type,
    'event_name', (select t.name from public.event_types t where t.id = v_booking.event_type_id),
    'package_name', (select p.name from public.event_packages p where p.id = v_booking.package_id),
    'event_date', v_booking.event_date,
    'start_time', v_booking.start_time,
    'guest_count', v_booking.guest_count,
    'contact_name', v_booking.contact_name,
    'special_requests', v_booking.special_requests,
    'created_at', v_booking.created_at,
    'quoted_total', v_total,
    'deposit_required', v_booking.deposit_required,
    'amount_paid', v_paid,
    'balance', case when v_total is not null then greatest(v_total - v_paid, 0) end,
    'timeline', coalesce((
      select jsonb_agg(jsonb_build_object('type', e.type, 'description', e.description, 'at', e.created_at) order by e.created_at)
        from public.booking_events e
       where e.booking_id = v_booking.id
         and e.type in ('created', 'status', 'payment', 'refund')
    ), '[]'::jsonb)
  );
end
$$;
