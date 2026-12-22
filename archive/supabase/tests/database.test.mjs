// Database rules, tested against an in-memory Postgres built from the real
// migration files. Run with `npm test`.

import { beforeAll, describe, expect, it } from "vitest";
import { as, createDatabase, createStaff, failure } from "./database.mjs";

let db;
let admin;
let staff;

const n = (value) => Number(value);
const one = async (sql, params = []) => (await db.query(sql, params)).rows[0];
const all = async (sql, params = []) => (await db.query(sql, params)).rows;
const scalar = async (sql, params = []) => Object.values(await one(sql, params))[0];
const today = () => scalar(`select public.business_today()::text`);

async function saveSale({ id = null, customer = null, category = "restaurant", discountType = "none", discountValue = 0, items }) {
  return scalar(`select public.save_sale($1, $2, $3, public.business_today(), $4, $5, null, $6::jsonb)`, [
    id,
    customer,
    category,
    discountType,
    discountValue,
    JSON.stringify(items),
  ]);
}
const pay = (saleId, bookingId, amount, method = "cash") =>
  scalar(`select public.record_payment($1, $2, $3, $4, null, null, null)`, [saleId, bookingId, amount, method]);
const refund = (saleId, bookingId, amount, reason = "Guest request") =>
  scalar(`select public.record_refund($1, $2, $3, 'cash', $4, null)`, [saleId, bookingId, amount, reason]);
const sale = (id) => one(`select * from public.sales where id = $1`, [id]);
const booking = (id) => one(`select * from public.bookings where id = $1`, [id]);

beforeAll(async () => {
  db = await createDatabase();
}, 120_000);

describe("first-time setup", () => {
  it("is required until an owner exists, and can be claimed only once", async () => {
    expect(await as(db, null, () => scalar(`select public.setup_required()`))).toBe(true);

    const first = (await one(`insert into auth.users (email) values ('owner@example.test') returning id`)).id;
    const second = (await one(`insert into auth.users (email) values ('other@example.test') returning id`)).id;

    expect(await scalar(`select public.claim_owner($1, 'Owner@Example.test ', ' The Owner ')`, [first])).toBe(true);
    expect(await scalar(`select public.claim_owner($1, 'other@example.test', 'Someone Else')`, [second])).toBe(false);
    expect(await scalar(`select public.setup_required()`)).toBe(false);

    const profile = await one(`select * from public.profiles where id = $1`, [first]);
    expect(profile).toMatchObject({ email: "owner@example.test", full_name: "The Owner", role: "admin", is_active: true });
    admin = first;
    await db.query(`delete from auth.users where id = $1`, [second]);
  });

  it("cannot be claimed by visitors or signed-in users", async () => {
    const error = await as(db, admin, () => failure(db.query(`select public.claim_owner($1, 'x@example.test', 'X')`, [admin])));
    expect(error.message).toMatch(/permission denied/i);
    const anonError = await as(db, null, () => failure(db.query(`select public.claim_owner($1, 'x@example.test', 'X')`, [admin])));
    expect(anonError.message).toMatch(/permission denied/i);
  });

  it("keeps at least one active administrator", async () => {
    staff = await createStaff(db, { email: "staff@example.test", fullName: "Sam Staff" });
    const demote = await as(db, admin, () => failure(db.query(`update public.profiles set role = 'staff' where id = $1`, [admin])));
    expect(demote.message).toMatch(/at least one active administrator/i);
    const escalate = await as(db, staff, () => failure(db.query(`update public.profiles set role = 'admin' where id = $1`, [staff])));
    expect(escalate.message).toMatch(/only an administrator/i);
  });
});

describe("access control", () => {
  it("lets visitors read public content but no business records", async () => {
    await as(db, null, async () => {
      expect((await all(`select * from public.business_settings`)).length).toBe(1);
      expect((await all(`select * from public.event_types`)).length).toBe(6);
      for (const table of ["customers", "bookings", "sales", "sale_items", "payments", "expenses", "audit_logs", "profiles", "notifications"]) {
        const error = await failure(db.query(`select * from public.${table}`));
        expect(error.message, table).toMatch(/permission denied/i);
      }
      const call = await failure(db.query(`select public.dashboard_overview()`));
      expect(call.message).toMatch(/permission denied/i);
    });
  });

  it("treats a signed-in user without a staff profile as having no access", async () => {
    const stranger = (await one(`insert into auth.users (email) values ('stranger@example.test') returning id`)).id;
    await as(db, stranger, async () => {
      expect((await all(`select * from public.customers`)).length).toBe(0);
      const error = await failure(saveSale({ items: [{ description: "Coffee", quantity: 1, unit_price: 100 }] }));
      expect(error.message).toMatch(/do not have access/i);
    });
  });

  it("gives sales, line items and payments no direct write access, even to administrators", async () => {
    await as(db, admin, async () => {
      for (const statement of [
        `insert into public.sales (category, sale_date) values ('restaurant', public.business_today())`,
        `update public.sales set total = 0`,
        `delete from public.sales`,
        `insert into public.payments (sale_id, method, amount) values (gen_random_uuid(), 'cash', 1)`,
        `update public.payments set amount = 1`,
        `delete from public.sale_items`,
      ]) {
        const error = await failure(db.query(statement));
        expect(error.message, statement).toMatch(/permission denied/i);
      }
    });
  });

  it("keeps finances from staff: no expenses, no reports, no audit trail", async () => {
    await as(db, admin, () =>
      db.query(`insert into public.expenses (category, description, amount, payment_method) values ('utilities', 'Electricity', 1500, 'cash')`),
    );
    await as(db, staff, async () => {
      expect((await all(`select * from public.expenses`)).length).toBe(0);
      expect((await all(`select * from public.audit_logs`)).length).toBe(0);
      const insert = await failure(
        db.query(`insert into public.expenses (category, description, amount, payment_method) values ('utilities', 'Water', 10, 'cash')`),
      );
      expect(insert.message).toMatch(/row-level security/i);
      for (const call of [
        `select public.dashboard_overview()`,
        `select public.report_summary(public.business_today(), public.business_today(), null, null)`,
        `select * from public.report_payment_methods(public.business_today(), public.business_today())`,
        `select public.load_sample_data()`,
      ]) {
        const error = await failure(db.query(call));
        expect(error.message, call).toMatch(/administrator/i);
      }
    });
    await as(db, admin, async () => expect((await all(`select * from public.expenses`)).length).toBe(1));
  });
});

describe("sales, payments and refunds", () => {
  let saleId;

  it("derives totals from the line items, rounding each to the centavo", async () => {
    saleId = await as(db, staff, () =>
      saveSale({
        discountType: "percent",
        discountValue: 10,
        items: [
          { description: "Grilled fish", quantity: 2, unit_price: 349.5 },
          { description: "Calamansi juice", quantity: 3, unit_price: 85.25 },
          { description: "Shared platter", quantity: 0.5, unit_price: 1250.99 },
        ],
      }),
    );
    const row = await sale(saleId);
    // 699.00 + 255.75 + 625.50 (625.495 rounds half up) = 1,580.25; 10% = 158.03 (158.025 rounds half up)
    expect(n(row.subtotal)).toBe(1580.25);
    expect(n(row.discount_amount)).toBe(158.03);
    expect(n(row.total)).toBe(1422.22);
    expect(n(row.amount_paid)).toBe(0);
    expect(n(row.balance_due)).toBe(1422.22);
    expect(row.payment_status).toBe("unpaid");
    expect(row.reference).toMatch(/^TXN-\d{6}-\d{5}$/);
    expect(row.created_by).toBe(staff);
  });

  it("rejects invalid transactions", async () => {
    await as(db, staff, async () => {
      expect((await failure(saveSale({ items: [] }))).message).toMatch(/at least one item/i);
      expect((await failure(saveSale({ items: [{ description: " ", quantity: 1, unit_price: 5 }] }))).message).toMatch(/description/i);
      expect((await failure(saveSale({ items: [{ description: "Tea", quantity: 0, unit_price: 5 }] }))).message).toMatch(/quantity/i);
      expect((await failure(saveSale({ items: [{ description: "Tea", quantity: 1, unit_price: -1 }] }))).message).toMatch(/price/i);
      const pct = await failure(saveSale({ discountType: "percent", discountValue: 101, items: [{ description: "Tea", quantity: 1, unit_price: 5 }] }));
      expect(pct.message).toMatch(/cannot exceed 100/i);
      const future = await failure(
        db.query(`select public.save_sale(null, null, 'restaurant', public.business_today() + 1, 'none', 0, null, '[{"description":"Tea","quantity":1,"unit_price":5}]'::jsonb)`),
      );
      expect(future.message).toMatch(/future/i);
    });
  });

  it("caps an amount discount at the subtotal", async () => {
    const id = await as(db, staff, () =>
      saveSale({ discountType: "amount", discountValue: 500, items: [{ description: "Coffee", quantity: 1, unit_price: 120 }] }),
    );
    const row = await sale(id);
    expect(n(row.discount_amount)).toBe(120);
    expect(n(row.total)).toBe(0);
    expect(row.payment_status).toBe("paid");
  });

  it("tracks partial and full payments and refuses overpayment", async () => {
    await as(db, staff, async () => {
      await pay(saleId, null, 500, "gcash");
      let row = await sale(saleId);
      expect(n(row.amount_paid)).toBe(500);
      expect(n(row.balance_due)).toBe(922.22);
      expect(row.payment_status).toBe("partial");

      expect((await failure(pay(saleId, null, 922.23))).message).toMatch(/exceeds the balance due/i);
      expect((await failure(pay(saleId, null, 0))).message).toMatch(/greater than zero/i);
      expect((await failure(pay(saleId, null, 10.005))).message).toMatch(/two decimal places/i);

      await pay(saleId, null, 922.22, "cash");
      row = await sale(saleId);
      expect(n(row.amount_paid)).toBe(1422.22);
      expect(n(row.balance_due)).toBe(0);
      expect(row.payment_status).toBe("paid");
    });
    const payments = await all(`select * from public.payments where sale_id = $1 order by created_at`, [saleId]);
    expect(payments.map((p) => p.reference).every((r) => /^PMT-\d{6}-\d{5}$/.test(r))).toBe(true);
    expect(payments[0].received_by).toBe(staff);
  });

  it("will not let an edit drop the total below what has been paid", async () => {
    const error = await as(db, staff, () => failure(saveSale({ id: saleId, items: [{ description: "Coffee", quantity: 1, unit_price: 100 }] })));
    expect(error.message).toMatch(/cannot be less than the amount already paid/i);
    expect(n((await sale(saleId)).total)).toBe(1422.22);
    expect(await scalar(`select count(*)::int from public.sale_items where sale_id = $1`, [saleId])).toBe(3);
  });

  it("keeps existing lines when a sale is edited, and removes dropped ones", async () => {
    const id = await as(db, staff, () =>
      saveSale({ items: [{ description: "Soup", quantity: 1, unit_price: 150 }, { description: "Rice", quantity: 2, unit_price: 40 }] }),
    );
    const before = await all(`select id, description from public.sale_items where sale_id = $1 order by sort_order`, [id]);
    await as(db, staff, () =>
      saveSale({
        id,
        items: [{ id: before[1].id, description: "Garlic rice", quantity: 3, unit_price: 45 }, { description: "Dessert", quantity: 1, unit_price: 180 }],
      }),
    );
    const after = await all(`select id, description, line_total from public.sale_items where sale_id = $1 order by sort_order`, [id]);
    expect(after.map((i) => i.description)).toEqual(["Garlic rice", "Dessert"]);
    expect(after[0].id).toBe(before[1].id);
    expect(n((await sale(id)).total)).toBe(315);
  });

  it("limits refunds and voids to administrators, and keeps the sale total gross", async () => {
    expect((await as(db, staff, () => failure(refund(saleId, null, 100)))).message).toMatch(/only an administrator/i);

    await as(db, admin, async () => {
      expect((await failure(refund(saleId, null, 100, " "))).message).toMatch(/reason/i);
      expect((await failure(refund(saleId, null, 1422.23))).message).toMatch(/has been collected/i);
      await refund(saleId, null, 422.22);
    });
    let row = await sale(saleId);
    expect(n(row.total)).toBe(1422.22);
    expect(n(row.amount_paid)).toBe(1422.22);
    expect(n(row.amount_refunded)).toBe(422.22);

    await as(db, admin, () => refund(saleId, null, 1000));
    row = await sale(saleId);
    expect(row.payment_status).toBe("refunded");
    expect(n(row.balance_due)).toBe(0);
    expect((await as(db, admin, () => failure(refund(saleId, null, 0.01)))).message).toMatch(/has been collected/i);
  });

  it("voids an entry made in error and reopens the balance", async () => {
    const id = await as(db, staff, () => saveSale({ items: [{ description: "Banquet tray", quantity: 1, unit_price: 2000 }] }));
    const paymentId = await as(db, staff, () => pay(id, null, 2000));
    expect((await as(db, staff, () => failure(db.query(`select public.void_payment($1, 'Wrong sale')`, [paymentId])))).message).toMatch(
      /only an administrator/i,
    );
    expect((await as(db, admin, () => failure(db.query(`select public.void_sale($1, 'Entered twice')`, [id])))).message).toMatch(/still holds/i);

    await as(db, admin, () => db.query(`select public.void_payment($1, 'Recorded on the wrong sale')`, [paymentId]));
    let row = await sale(id);
    expect(n(row.amount_paid)).toBe(0);
    expect(row.payment_status).toBe("unpaid");
    expect(n(row.balance_due)).toBe(2000);
    expect((await as(db, admin, () => failure(db.query(`select public.void_payment($1, 'Again')`, [paymentId])))).message).toMatch(/already been voided/i);

    await as(db, admin, () => db.query(`select public.void_sale($1, 'Entered twice')`, [id]));
    row = await sale(id);
    expect(row.voided_at).not.toBeNull();
    expect(n(row.balance_due)).toBe(0);
    expect((await as(db, staff, () => failure(saveSale({ id, items: [{ description: "x", quantity: 1, unit_price: 1 }] })))).message).toMatch(/voided/i);
    expect((await as(db, staff, () => failure(pay(id, null, 10)))).message).toMatch(/voided/i);
  });
});

describe("website reservation requests", () => {
  let reference;
  const request = (overrides = {}) => {
    const r = {
      name: "Maria Santos",
      phone: "0917 555 0142",
      email: "Maria.Santos@example.test",
      type: "dining",
      daysAhead: 7,
      time: "18:30",
      guests: 4,
      requests: "Window table if possible",
      ...overrides,
    };
    return scalar(
      `select public.create_booking_request($1, $2, $3, $4, public.business_today() + $5::int, $6, $7, null, null, $8)`,
      [r.name, r.phone, r.email, r.type, r.daysAhead, r.time, r.guests, r.requests],
    );
  };

  it("accepts a request from a visitor and creates the customer, timeline and notification", async () => {
    const result = await as(db, null, () => request());
    reference = result.reference;
    expect(reference).toMatch(/^RSV-[A-Z0-9]{6}$/);
    expect(result.status).toBe("pending");

    const row = await one(`select * from public.bookings where reference = $1`, [reference]);
    expect(row).toMatchObject({ source: "website", status: "pending", guest_count: 4, contact_email: "maria.santos@example.test" });
    const customer = await one(`select * from public.customers where id = $1`, [row.customer_id]);
    expect(customer.full_name).toBe("Maria Santos");
    expect(await scalar(`select count(*)::int from public.booking_events where booking_id = $1 and type = 'created'`, [row.id])).toBe(1);
    expect(await scalar(`select count(*)::int from public.notifications where type = 'booking_request'`)).toBe(1);
  });

  it("reuses the customer record for the same person", async () => {
    await as(db, null, () => request({ name: "Maria S.", phone: "+63 917 555 0142", email: "another@example.test", daysAhead: 9 }));
    expect(await scalar(`select count(*)::int from public.customers where full_name ilike 'Maria%'`)).toBe(1);
  });

  it("validates what visitors send", async () => {
    await as(db, null, async () => {
      expect((await failure(request({ name: "M" }))).message).toMatch(/full name/i);
      expect((await failure(request({ phone: "12345" }))).message).toMatch(/contact number/i);
      expect((await failure(request({ email: "not-an-email" }))).message).toMatch(/email/i);
      expect((await failure(request({ daysAhead: -1 }))).message).toMatch(/today onwards/i);
      expect((await failure(request({ daysAhead: 800 }))).message).toMatch(/two years/i);
      expect((await failure(request({ guests: 0 }))).message).toMatch(/number of guests/i);
    });
  });

  it("shows the status only to someone who knows the reference and the contact used", async () => {
    await as(db, null, async () => {
      const byEmail = await scalar(`select public.get_booking_status($1, 'MARIA.SANTOS@example.test')`, [reference]);
      expect(byEmail).toMatchObject({ reference, status: "pending", guest_count: 4, quoted_total: null, balance: null });
      expect(byEmail.timeline.length).toBeGreaterThan(0);
      const byPhone = await scalar(`select public.get_booking_status($1, '09175550142')`, [reference.replace("RSV-", "").toLowerCase()]);
      expect(byPhone.reference).toBe(reference);
      expect(await scalar(`select public.get_booking_status($1, 'someone@else.test')`, [reference])).toBeNull();
      expect(await scalar(`select public.get_booking_status('RSV-ZZZZZZ', 'maria.santos@example.test')`)).toBeNull();
    });
  });

  it("stops repeated submissions from one contact", async () => {
    await as(db, null, async () => {
      for (let i = 0; i < 3; i += 1) await request({ daysAhead: 20 + i });
      expect((await failure(request({ daysAhead: 30 }))).message).toMatch(/already received several requests/i);
    });
  });

  it("can be switched off", async () => {
    await as(db, admin, () => db.query(`update public.business_settings set reservations_enabled = false where id = 1`));
    expect((await as(db, null, () => failure(request({ email: "new@example.test", phone: "0918 000 1111" })))).message).toMatch(/not being accepted/i);
    await as(db, admin, () => db.query(`update public.business_settings set reservations_enabled = true where id = 1`));
  });
});

describe("deposits and converting a reservation into a sale", () => {
  let bookingId;
  let customerId;

  it("lets staff create a reservation and record a deposit against it", async () => {
    await as(db, staff, async () => {
      customerId = (await one(`insert into public.customers (full_name, phone) values ('Jose Rizal Reyes', '0920 111 2222') returning id`)).id;
      const eventType = await scalar(`select id from public.event_types where slug = 'weddings'`);
      bookingId = (
        await one(
          `insert into public.bookings (customer_id, contact_name, contact_phone, reservation_type, event_type_id, event_date, start_time, guest_count, quoted_total, deposit_required, source)
           values ($1, 'Jose Rizal Reyes', '0920 111 2222', 'event', $2, public.business_today() + 30, '16:00', 120, 85000, 20000, 'staff') returning id`,
          [customerId, eventType],
        )
      ).id;
      await pay(null, bookingId, 20000, "bank_transfer");
      expect((await failure(pay(null, bookingId, 65000.01))).message).toMatch(/exceeds the remaining balance/i);
    });
    const row = await booking(bookingId);
    expect(row.reference).toMatch(/^RSV-/);
    expect(n(row.amount_paid)).toBe(20000);
    expect(row.created_by).toBe(staff);
    expect(await scalar(`select count(*)::int from public.booking_events where booking_id = $1 and type = 'payment'`, [bookingId])).toBe(1);
  });

  it("only converts confirmed reservations, and only for administrators", async () => {
    const convert = () => scalar(`select public.convert_booking_to_sale($1)`, [bookingId]);
    expect((await as(db, staff, () => failure(convert()))).message).toMatch(/only an administrator/i);
    expect((await as(db, admin, () => failure(convert()))).message).toMatch(/confirmed or completed/i);
  });

  it("moves the deposit onto one sale without counting anything twice", async () => {
    await as(db, staff, () => db.query(`update public.bookings set status = 'confirmed' where id = $1`, [bookingId]));
    const paymentsBefore = await one(`select count(*)::int as count, sum(amount) as total from public.payments where voided_at is null and kind = 'payment'`);
    const date = await today();
    const summaryBefore = await as(db, admin, () => scalar(`select public.report_summary(null, null, null, null)`));

    const saleId = await as(db, admin, () => scalar(`select public.convert_booking_to_sale($1)`, [bookingId]));

    const row = await sale(saleId);
    expect(row).toMatchObject({ booking_id: bookingId, customer_id: customerId, category: "event" });
    // The event is in the future, so the sale is dated today rather than on the event date.
    expect(await scalar(`select sale_date::text from public.sales where id = $1`, [saleId])).toBe(date);
    expect(n(row.total)).toBe(85000);
    expect(n(row.amount_paid)).toBe(20000);
    expect(n(row.balance_due)).toBe(65000);
    expect(row.payment_status).toBe("partial");
    expect((await booking(bookingId)).sale_id).toBe(saleId);

    const paymentsAfter = await one(`select count(*)::int as count, sum(amount) as total from public.payments where voided_at is null and kind = 'payment'`);
    expect(paymentsAfter).toEqual(paymentsBefore);
    const summaryAfter = await as(db, admin, () => scalar(`select public.report_summary(null, null, null, null)`));
    expect(n(summaryAfter.current.collected)).toBe(n(summaryBefore.current.collected));
    expect(n(summaryAfter.current.gross_revenue)).toBe(n(summaryBefore.current.gross_revenue) + 85000);

    await as(db, admin, async () => {
      expect((await failure(db.query(`select public.convert_booking_to_sale($1)`, [bookingId]))).message).toMatch(/already been converted/i);
    });
    await as(db, staff, async () => {
      expect((await failure(pay(null, bookingId, 1000))).message).toMatch(/record the payment on the transaction/i);
      await pay(saleId, null, 65000, "bank_transfer");
    });
    expect((await sale(saleId)).payment_status).toBe("paid");
    expect(await scalar(`select count(*)::int from public.sales where booking_id = $1 and voided_at is null`, [bookingId])).toBe(1);
  });

  it("blocks cancelling a reservation that has a sale, and deleting one with payments", async () => {
    const cancel = await as(db, staff, () =>
      failure(db.query(`update public.bookings set status = 'cancelled', cancelled_reason = 'Changed plans' where id = $1`, [bookingId])),
    );
    expect(cancel.message).toMatch(/already has a sales transaction/i);
    const remove = await as(db, admin, () => failure(db.query(`delete from public.bookings where id = $1`, [bookingId])));
    expect(remove.message).toMatch(/foreign key|violates/i);
  });
});

describe("reports", () => {
  it("reconcile with the underlying records", async () => {
    const summary = (await as(db, admin, () => scalar(`select public.report_summary(null, null, null, null)`))).current;
    const sales = await one(
      `select coalesce(sum(total), 0) as gross, count(*)::int as count, coalesce(sum(balance_due), 0) as outstanding from public.sales where voided_at is null`,
    );
    const money = await one(
      `select coalesce(sum(amount) filter (where kind = 'payment'), 0) as collected, coalesce(sum(amount) filter (where kind = 'refund'), 0) as refunds
         from public.payments where voided_at is null`,
    );
    const expenses = await scalar(`select coalesce(sum(amount), 0) from public.expenses`);

    expect(n(summary.gross_revenue)).toBe(n(sales.gross));
    expect(summary.transactions).toBe(sales.count);
    expect(n(summary.outstanding)).toBe(n(sales.outstanding));
    expect(n(summary.collected)).toBe(n(money.collected));
    expect(n(summary.refunds)).toBe(n(money.refunds));
    expect(n(summary.expenses)).toBe(n(expenses));
    expect(n(summary.net_profit)).toBeCloseTo(n(sales.gross) - n(money.refunds) - n(expenses), 2);
    expect(n(summary.restaurant_revenue) + n(summary.event_revenue) + n(summary.other_revenue)).toBeCloseTo(n(summary.gross_revenue), 2);
  });

  it("produce every report without error", async () => {
    await as(db, admin, async () => {
      const overview = await scalar(`select public.dashboard_overview()`);
      expect(Object.keys(overview)).toEqual(
        expect.arrayContaining(["as_of", "today", "week", "month", "year", "all_time", "bookings", "receivables", "deposits_held", "record_counts"]),
      );
      expect(n(overview.today.current.gross_revenue)).toBeGreaterThan(0);

      for (const bucket of ["day", "week", "month", "year"]) {
        const series = await all(`select * from public.report_revenue_series(public.business_today() - 40, public.business_today(), $1, null)`, [bucket]);
        expect(series.length, bucket).toBeGreaterThan(0);
        const total = series.reduce((sum, point) => sum + n(point.revenue), 0);
        expect(total, bucket).toBeCloseTo(n(overview.all_time.current.gross_revenue), 2);
      }
      const restaurantOnly = await all(`select * from public.report_revenue_series(public.business_today() - 40, public.business_today(), 'day', 'restaurant')`);
      expect(restaurantOnly.every((p) => n(p.event) === 0)).toBe(true);

      const methods = await all(`select * from public.report_payment_methods(null, null)`);
      expect(methods.map((m) => m.method).sort()).toEqual(["bank_transfer", "cash", "gcash", "other"]);
      expect(methods.reduce((s, m) => s + n(m.collected), 0)).toBeCloseTo(n(overview.all_time.current.collected), 2);

      expect((await all(`select * from public.report_top_products(null, null, 5)`)).length).toBeGreaterThan(0);
      expect((await all(`select * from public.report_menu_categories(null, null)`)).length).toBeGreaterThan(0);
      expect((await all(`select * from public.report_expense_categories(null, null)`)).length).toBe(8);
      expect((await all(`select * from public.report_customers(null, null, 10)`)).length).toBeGreaterThan(0);
      expect((await all(`select * from public.customer_summaries`)).length).toBeGreaterThan(0);
    });
  });
});

describe("audit trail", () => {
  it("records who changed what, storing only the fields that changed", async () => {
    const id = (await as(db, staff, () => one(`insert into public.customers (full_name, phone) values ('Ana Cruz', '0919 222 3333') returning id`))).id;
    await as(db, staff, () => db.query(`update public.customers set phone = '0919 222 4444' where id = $1`, [id]));
    const logs = await as(db, admin, () => all(`select * from public.audit_logs where table_name = 'customers' and record_id = $1 order by id`, [id]));
    expect(logs.map((l) => l.action)).toEqual(["insert", "update"]);
    expect(logs[1].actor_id).toBe(staff);
    expect(logs[1].actor_name).toBe("Sam Staff");
    expect(logs[1].changed_fields).toEqual(["phone"]);
    expect(logs[1].old_data).toEqual({ phone: "0919 222 3333" });
    expect(logs[1].new_data).toEqual({ phone: "0919 222 4444" });
  });

  it("cannot be edited", async () => {
    const error = await as(db, admin, () => failure(db.query(`delete from public.audit_logs`)));
    expect(error.message).toMatch(/permission denied/i);
  });
});

describe("sample data", () => {
  let before;

  it("loads as clearly marked sample records that visitors never see", async () => {
    before = await one(`select
      (select count(*)::int from public.sales) as sales,
      (select count(*)::int from public.payments) as payments,
      (select count(*)::int from public.bookings) as bookings,
      (select count(*)::int from public.customers) as customers,
      (select count(*)::int from public.expenses) as expenses`);

    const started = Date.now();
    const result = await as(db, admin, () => scalar(`select public.load_sample_data()`));
    const elapsed = Date.now() - started;
    console.info(`load_sample_data: ${elapsed} ms`, result);

    expect(await scalar(`select sample_data_loaded from public.business_settings where id = 1`)).toBe(true);
    expect(await scalar(`select count(*)::int from public.sales where is_sample`)).toBeGreaterThan(100);
    expect(await scalar(`select count(*)::int from public.products where is_sample`)).toBeGreaterThan(0);
    // Every payment on a sample sale or reservation is itself marked as a sample.
    expect(
      await scalar(`select count(*)::int from public.payments p
        left join public.sales s on s.id = p.sale_id left join public.bookings b on b.id = p.booking_id
        where (coalesce(s.is_sample, false) or coalesce(b.is_sample, false)) and not p.is_sample`),
    ).toBe(0);
    // Derived totals stay consistent on generated records.
    expect(
      await scalar(`select count(*)::int from public.sales s
        where s.subtotal <> (select coalesce(sum(i.line_total), 0) from public.sale_items i where i.sale_id = s.id)
           or s.total <> s.subtotal - s.discount_amount
           or s.amount_paid <> (select coalesce(sum(p.amount), 0) from public.payments p where p.sale_id = s.id and p.kind = 'payment' and p.voided_at is null)`),
    ).toBe(0);

    await as(db, null, async () => {
      expect((await all(`select * from public.products`)).length).toBe(0);
      expect((await all(`select * from public.product_categories`)).length).toBe(0);
      expect((await all(`select * from public.event_packages`)).length).toBe(0);
      expect((await all(`select * from public.gallery_images`)).length).toBe(0);
      expect((await all(`select * from public.testimonials`)).length).toBe(0);
    });
    await as(db, staff, async () => expect((await all(`select * from public.products`)).length).toBeGreaterThan(0));

    expect((await as(db, admin, () => failure(db.query(`select public.load_sample_data()`)))).message).toMatch(/already/i);
  }, 120_000);

  it("keeps sample reservations out of the public status lookup", async () => {
    const sample = await one(`select reference, contact_email, contact_phone from public.bookings where is_sample limit 1`);
    const found = await as(db, null, () => scalar(`select public.get_booking_status($1, $2)`, [sample.reference, sample.contact_email ?? sample.contact_phone]));
    expect(found).toBeNull();
  });

  it("is removed completely, leaving real records untouched", async () => {
    await as(db, admin, () => scalar(`select public.clear_sample_data()`));
    const after = await one(`select
      (select count(*)::int from public.sales) as sales,
      (select count(*)::int from public.payments) as payments,
      (select count(*)::int from public.bookings) as bookings,
      (select count(*)::int from public.customers) as customers,
      (select count(*)::int from public.expenses) as expenses`);
    expect(after).toEqual(before);
    expect(await scalar(`select sample_data_loaded from public.business_settings where id = 1`)).toBe(false);
    for (const table of ["sales", "payments", "bookings", "customers", "expenses", "products", "product_categories", "event_packages", "gallery_images", "testimonials"]) {
      expect(await scalar(`select count(*)::int from public.${table} where is_sample`), table).toBe(0);
    }
  }, 120_000);
});
