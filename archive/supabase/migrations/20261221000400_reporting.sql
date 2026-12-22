-- Bayfront Oasis · 04 · Reporting
-- Every figure on the dashboard and in the reports is computed here, from
-- recorded sales, payments and expenses. Definitions used throughout:
--
--   Gross revenue   Sum of sale totals (after discounts) dated in the period, excluding voided sales.
--   Collected       Payments actually received in the period, including deposits on reservations.
--   Refunds         Money returned to customers in the period.
--   Outstanding     Unpaid balance on the sales dated in the period.
--   Expenses        Recorded expenses dated in the period.
--   Net profit      Gross revenue − refunds − expenses. An estimate, not an accounting statement.

create or replace function private.require_admin()
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.is_admin() then
    raise exception 'This information is available to administrators only.' using errcode = '42501';
  end if;
end
$$;

-- Null bounds mean "no limit" on that side.
create or replace function private.fin_summary(p_from date, p_to date)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with s as (
    select
      coalesce(sum(sa.total), 0) as gross,
      coalesce(sum(sa.total) filter (where sa.category = 'restaurant'), 0) as restaurant,
      coalesce(sum(sa.total) filter (where sa.category = 'event'), 0) as event,
      coalesce(sum(sa.total) filter (where sa.category = 'other'), 0) as other,
      coalesce(sum(sa.discount_amount), 0) as discounts,
      coalesce(sum(sa.balance_due), 0) as outstanding,
      count(*) as transactions,
      count(*) filter (where sa.balance_due > 0) as open_transactions
    from public.sales sa
    where sa.voided_at is null
      and (p_from is null or sa.sale_date >= p_from)
      and (p_to is null or sa.sale_date <= p_to)
  ),
  p as (
    select
      coalesce(sum(pa.amount) filter (where pa.kind = 'payment'), 0) as collected,
      coalesce(sum(pa.amount) filter (where pa.kind = 'refund'), 0) as refunds,
      count(*) filter (where pa.kind = 'payment') as payment_count
    from public.payments pa
    where pa.voided_at is null
      and (p_from is null or pa.payment_date >= p_from)
      and (p_to is null or pa.payment_date <= p_to)
  ),
  e as (
    select coalesce(sum(ex.amount), 0) as expenses, count(*) as expense_count
    from public.expenses ex
    where (p_from is null or ex.expense_date >= p_from)
      and (p_to is null or ex.expense_date <= p_to)
  )
  select jsonb_build_object(
    'gross_revenue', s.gross,
    'restaurant_revenue', s.restaurant,
    'event_revenue', s.event,
    'other_revenue', s.other,
    'discounts', s.discounts,
    'transactions', s.transactions,
    'open_transactions', s.open_transactions,
    'outstanding', s.outstanding,
    'collected', p.collected,
    'refunds', p.refunds,
    'payment_count', p.payment_count,
    'expenses', e.expenses,
    'expense_count', e.expense_count,
    'net_profit', s.gross - p.refunds - e.expenses
  )
  from s, p, e
$$;

revoke all on function private.fin_summary(date, date) from public, anon, authenticated;
revoke all on function private.require_admin() from public, anon, authenticated;

-- Summary for any period, optionally with a comparison period.
create or replace function public.report_summary(
  p_from date,
  p_to date,
  p_prev_from date default null,
  p_prev_to date default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_admin();
  if p_from is not null and p_to is not null and p_from > p_to then
    raise exception 'The start date must be on or before the end date.' using errcode = '22023';
  end if;
  return jsonb_build_object(
    'from', p_from,
    'to', p_to,
    'current', private.fin_summary(p_from, p_to),
    'previous', case
      when p_prev_from is not null and p_prev_to is not null then private.fin_summary(p_prev_from, p_prev_to)
    end,
    'previous_from', p_prev_from,
    'previous_to', p_prev_to
  );
end
$$;

-- Executive overview. Each period is compared with the same number of days in the period before it.
create or replace function public.dashboard_overview()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date := public.business_today();
  v_week date := date_trunc('week', v_today::timestamp)::date;
  v_month date := date_trunc('month', v_today::timestamp)::date;
  v_year date := date_trunc('year', v_today::timestamp)::date;
  v_prev_month_from date := (v_month - interval '1 month')::date;
  v_prev_month_to date := least((v_today - interval '1 month')::date, v_month - 1);
  v_prev_year_from date := (v_year - interval '1 year')::date;
  v_prev_year_to date := (v_today - interval '1 year')::date;
begin
  perform private.require_admin();
  return jsonb_build_object(
    'as_of', v_today,
    'generated_at', now(),
    'today', jsonb_build_object(
      'from', v_today, 'to', v_today,
      'previous_from', v_today - 1, 'previous_to', v_today - 1,
      'current', private.fin_summary(v_today, v_today),
      'previous', private.fin_summary(v_today - 1, v_today - 1)),
    'week', jsonb_build_object(
      'from', v_week, 'to', v_today,
      'previous_from', v_week - 7, 'previous_to', v_today - 7,
      'current', private.fin_summary(v_week, v_today),
      'previous', private.fin_summary(v_week - 7, v_today - 7)),
    'month', jsonb_build_object(
      'from', v_month, 'to', v_today,
      'previous_from', v_prev_month_from, 'previous_to', v_prev_month_to,
      'current', private.fin_summary(v_month, v_today),
      'previous', private.fin_summary(v_prev_month_from, v_prev_month_to)),
    'year', jsonb_build_object(
      'from', v_year, 'to', v_today,
      'previous_from', v_prev_year_from, 'previous_to', v_prev_year_to,
      'current', private.fin_summary(v_year, v_today),
      'previous', private.fin_summary(v_prev_year_from, v_prev_year_to)),
    'all_time', jsonb_build_object('current', private.fin_summary(null, null)),
    'bookings', jsonb_build_object(
      'confirmed_upcoming', (select count(*) from public.bookings b where b.status = 'confirmed' and b.event_date >= v_today),
      'pending', (select count(*) from public.bookings b where b.status = 'pending'),
      'pending_overdue', (select count(*) from public.bookings b where b.status = 'pending' and b.event_date < v_today),
      'today', (select count(*) from public.bookings b where b.event_date = v_today and b.status in ('pending', 'confirmed'))
    ),
    'receivables', jsonb_build_object(
      'total', (select coalesce(sum(s.balance_due), 0) from public.sales s where s.voided_at is null),
      'count', (select count(*) from public.sales s where s.voided_at is null and s.balance_due > 0)
    ),
    -- Deposits received on reservations that have not yet become a sale.
    'deposits_held', jsonb_build_object(
      'total', (select coalesce(sum(b.amount_paid), 0) from public.bookings b where b.sale_id is null and b.amount_paid > 0),
      'count', (select count(*) from public.bookings b where b.sale_id is null and b.amount_paid > 0)
    ),
    'record_counts', jsonb_build_object(
      'sales', (select count(*) from public.sales),
      'payments', (select count(*) from public.payments),
      'expenses', (select count(*) from public.expenses),
      'bookings', (select count(*) from public.bookings),
      'first_sale_date', (select min(s.sale_date) from public.sales s where s.voided_at is null)
    )
  );
end
$$;

-- Revenue, collections and expenses over time. p_bucket: day | week | month | year.
-- With p_category set, expenses are omitted and collections count only payments on sales of that category.
create or replace function public.report_revenue_series(
  p_from date,
  p_to date,
  p_bucket text default 'day',
  p_category public.sale_category default null
)
returns table (
  bucket date,
  revenue numeric,
  restaurant numeric,
  event numeric,
  other numeric,
  transactions bigint,
  collected numeric,
  refunds numeric,
  expenses numeric
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_admin();
  if p_bucket not in ('day', 'week', 'month', 'year') then
    raise exception 'Unknown grouping "%".', p_bucket using errcode = '22023';
  end if;
  if p_from is null or p_to is null or p_from > p_to then
    raise exception 'Choose a valid date range.' using errcode = '22023';
  end if;
  if p_to - p_from > 3660 then
    raise exception 'Choose a range of ten years or less.' using errcode = '22023';
  end if;
  if p_bucket = 'day' and p_to - p_from > 800 then
    raise exception 'Daily figures are limited to about two years. Group by week or month for longer ranges.' using errcode = '22023';
  end if;

  return query
  with b as (
    select gs::date as d
      from generate_series(
        date_trunc(p_bucket, p_from::timestamp),
        date_trunc(p_bucket, p_to::timestamp),
        ('1 ' || p_bucket)::interval
      ) as gs
  ),
  s as (
    select date_trunc(p_bucket, sa.sale_date::timestamp)::date as d,
           sum(sa.total) as revenue,
           sum(sa.total) filter (where sa.category = 'restaurant') as restaurant,
           sum(sa.total) filter (where sa.category = 'event') as event,
           sum(sa.total) filter (where sa.category = 'other') as other,
           count(*) as transactions
      from public.sales sa
     where sa.voided_at is null
       and sa.sale_date between p_from and p_to
       and (p_category is null or sa.category = p_category)
     group by 1
  ),
  p as (
    select date_trunc(p_bucket, pa.payment_date::timestamp)::date as d,
           sum(pa.amount) filter (where pa.kind = 'payment') as collected,
           sum(pa.amount) filter (where pa.kind = 'refund') as refunds
      from public.payments pa
      left join public.sales sa on sa.id = pa.sale_id
     where pa.voided_at is null
       and pa.payment_date between p_from and p_to
       and (p_category is null or sa.category = p_category)
     group by 1
  ),
  e as (
    select date_trunc(p_bucket, ex.expense_date::timestamp)::date as d,
           sum(ex.amount) as expenses
      from public.expenses ex
     where ex.expense_date between p_from and p_to
       and p_category is null
     group by 1
  )
  select b.d,
         coalesce(s.revenue, 0),
         coalesce(s.restaurant, 0),
         coalesce(s.event, 0),
         coalesce(s.other, 0),
         coalesce(s.transactions, 0),
         coalesce(p.collected, 0),
         coalesce(p.refunds, 0),
         coalesce(e.expenses, 0)
    from b
    left join s on s.d = b.d
    left join p on p.d = b.d
    left join e on e.d = b.d
   order by b.d;
end
$$;

create or replace function public.report_payment_methods(p_from date, p_to date)
returns table (
  method public.payment_method,
  collected numeric,
  refunds numeric,
  payment_count bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_admin();
  return query
  select m.method,
         coalesce(sum(pa.amount) filter (where pa.kind = 'payment'), 0),
         coalesce(sum(pa.amount) filter (where pa.kind = 'refund'), 0),
         count(pa.id) filter (where pa.kind = 'payment')
    from unnest(enum_range(null::public.payment_method)) as m(method)
    left join public.payments pa
      on pa.method = m.method
     and pa.voided_at is null
     and (p_from is null or pa.payment_date >= p_from)
     and (p_to is null or pa.payment_date <= p_to)
   group by m.method
   order by m.method;
end
$$;

-- Best-selling menu items. Revenue is the line total before any transaction-level discount.
create or replace function public.report_top_products(p_from date, p_to date, p_limit integer default 10)
returns table (
  product_id uuid,
  name text,
  category_name text,
  quantity numeric,
  revenue numeric,
  sale_count bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_admin();
  return query
  select si.product_id,
         coalesce(pr.name, si.description) as item_name,
         pc.name,
         sum(si.quantity),
         sum(si.line_total),
         count(distinct si.sale_id)
    from public.sale_items si
    join public.sales sa on sa.id = si.sale_id
    left join public.products pr on pr.id = si.product_id
    left join public.product_categories pc on pc.id = pr.category_id
   where sa.voided_at is null
     and si.package_id is null
     and (p_from is null or sa.sale_date >= p_from)
     and (p_to is null or sa.sale_date <= p_to)
   group by si.product_id, coalesce(pr.name, si.description), pc.name
   order by sum(si.line_total) desc, item_name
   limit greatest(1, least(coalesce(p_limit, 10), 200));
end
$$;

create or replace function public.report_menu_categories(p_from date, p_to date)
returns table (
  category_id uuid,
  category_name text,
  kind public.product_kind,
  quantity numeric,
  revenue numeric
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_admin();
  return query
  select pc.id,
         coalesce(pc.name, case when si.package_id is not null then 'Event packages' else 'Other items' end) as label,
         pc.kind,
         sum(si.quantity),
         sum(si.line_total)
    from public.sale_items si
    join public.sales sa on sa.id = si.sale_id
    left join public.products pr on pr.id = si.product_id
    left join public.product_categories pc on pc.id = pr.category_id
   where sa.voided_at is null
     and (p_from is null or sa.sale_date >= p_from)
     and (p_to is null or sa.sale_date <= p_to)
   group by pc.id, label, pc.kind
   order by sum(si.line_total) desc, label;
end
$$;

create or replace function public.report_expense_categories(p_from date, p_to date)
returns table (
  category public.expense_category,
  amount numeric,
  expense_count bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_admin();
  return query
  select c.category,
         coalesce(sum(ex.amount), 0),
         count(ex.id)
    from unnest(enum_range(null::public.expense_category)) as c(category)
    left join public.expenses ex
      on ex.category = c.category
     and (p_from is null or ex.expense_date >= p_from)
     and (p_to is null or ex.expense_date <= p_to)
   group by c.category
   order by c.category;
end
$$;

create or replace function public.report_customers(p_from date, p_to date, p_limit integer default 50)
returns table (
  customer_id uuid,
  full_name text,
  transactions bigint,
  revenue numeric,
  collected numeric,
  outstanding numeric,
  bookings bigint,
  last_sale_date date
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_admin();
  return query
  with s as (
    select sa.customer_id as cid,
           count(*) as transactions,
           sum(sa.total - sa.amount_refunded) as revenue,
           sum(sa.amount_paid - sa.amount_refunded) as collected,
           sum(sa.balance_due) as outstanding,
           max(sa.sale_date) as last_sale_date
      from public.sales sa
     where sa.voided_at is null
       and sa.customer_id is not null
       and (p_from is null or sa.sale_date >= p_from)
       and (p_to is null or sa.sale_date <= p_to)
     group by sa.customer_id
  ),
  b as (
    select bk.customer_id as cid, count(*) as bookings
      from public.bookings bk
     where bk.status <> 'cancelled'
       and (p_from is null or bk.event_date >= p_from)
       and (p_to is null or bk.event_date <= p_to)
     group by bk.customer_id
  )
  select c.id,
         c.full_name,
         coalesce(s.transactions, 0),
         coalesce(s.revenue, 0),
         coalesce(s.collected, 0),
         coalesce(s.outstanding, 0),
         coalesce(b.bookings, 0),
         s.last_sale_date
    from public.customers c
    left join s on s.cid = c.id
    left join b on b.cid = c.id
   where s.cid is not null or b.cid is not null
   order by coalesce(s.revenue, 0) desc, c.full_name
   limit greatest(1, least(coalesce(p_limit, 50), 1000));
end
$$;

-- ---------------------------------------------------------------------------
-- Customer relationship summary (read through the caller's own access rights)
-- ---------------------------------------------------------------------------
create view public.customer_summaries
with (security_invoker = true)
as
select
  c.id,
  c.full_name,
  c.phone,
  c.email,
  c.address,
  c.notes,
  c.is_sample,
  c.created_at,
  c.updated_at,
  coalesce(b.bookings_count, 0)::integer as bookings_count,
  coalesce(s.sales_count, 0)::integer as sales_count,
  coalesce(s.total_spent, 0)::numeric(14, 2) as total_spent,
  coalesce(s.outstanding, 0)::numeric(14, 2) as outstanding_balance,
  -- A visit is a sale, or a reservation that has not (yet) become a sale.
  (coalesce(s.sales_count, 0) + coalesce(b.open_bookings_count, 0))::integer as visits,
  (coalesce(s.sales_count, 0) + coalesce(b.open_bookings_count, 0)) >= 2 as is_returning,
  greatest(c.created_at, b.last_booking_at, s.last_sale_at, p.last_payment_at) as last_interaction_at,
  b.next_booking_date
from public.customers c
left join lateral (
  select count(*) as bookings_count,
         count(*) filter (where bk.sale_id is null and bk.status <> 'cancelled') as open_bookings_count,
         max(bk.created_at) as last_booking_at,
         min(bk.event_date) filter (where bk.event_date >= public.business_today() and bk.status in ('pending', 'confirmed')) as next_booking_date
    from public.bookings bk
   where bk.customer_id = c.id
) b on true
left join lateral (
  select count(*) as sales_count,
         sum(sa.total - sa.amount_refunded) as total_spent,
         sum(sa.balance_due) as outstanding,
         max(sa.created_at) as last_sale_at
    from public.sales sa
   where sa.customer_id = c.id and sa.voided_at is null
) s on true
left join lateral (
  select max(pa.paid_at) as last_payment_at
    from public.payments pa
    left join public.sales sa on sa.id = pa.sale_id
    left join public.bookings bk on bk.id = pa.booking_id
   where pa.voided_at is null
     and (sa.customer_id = c.id or bk.customer_id = c.id)
) p on true;
