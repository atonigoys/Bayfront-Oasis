// Business rules of the Google Sheets backend, tested in memory through the
// same request handler the website uses. Run with `npm test`.

import { beforeAll, describe, expect, it } from "vitest";
import { eq, failure, startBackend } from "./helpers.mjs";

const PASSWORD = "harbour-lights-42";
let backend;
let visitor;
let admin;
let staff;
let adminId;
let staffId;

const sale = (id) => admin.rows("sales", { filters: [eq("id", id)], single: "single" });
const booking = (id) => admin.rows("bookings", { filters: [eq("id", id)], single: "single" });
let today;

function saveSale(caller, { id = null, customer = null, category = "restaurant", discountType = "none", discountValue = 0, date = today, items }) {
  return caller.rpc("save_sale", {
    p_sale_id: id,
    p_customer_id: customer,
    p_category: category,
    p_sale_date: date,
    p_discount_type: discountType,
    p_discount_value: discountValue,
    p_notes: null,
    p_items: items,
  });
}
const pay = (caller, saleId, bookingId, amount, method = "cash") =>
  caller.rpc("record_payment", { p_sale_id: saleId, p_booking_id: bookingId, p_amount: amount, p_method: method });
const refund = (caller, saleId, bookingId, amount, reason = "Guest request") =>
  caller.rpc("record_refund", { p_sale_id: saleId, p_booking_id: bookingId, p_amount: amount, p_method: "cash", p_reason: reason });

beforeAll(() => {
  backend = startBackend();
  visitor = backend.as(null);
  today = visitor.rpc("business_today");
});

describe("first-time setup and accounts", () => {
  it("is required until an owner exists, and can be done only once", () => {
    expect(visitor.rpc("setup_required")).toBe(true);
    adminId = visitor.fn("setup-owner", { full_name: " The Owner ", email: "Owner@Example.test ", password: PASSWORD }).id;
    expect(visitor.rpc("setup_required")).toBe(false);
    expect(failure(() => visitor.fn("setup-owner", { full_name: "Someone", email: "x@example.test", password: PASSWORD })).message).toMatch(/already/i);

    admin = backend.as(backend.signIn("owner@example.test", PASSWORD));
    const profile = admin.rows("profiles", { filters: [eq("id", adminId)], single: "single" });
    expect(profile).toMatchObject({ email: "owner@example.test", full_name: "The Owner", role: "admin", is_active: true });
    expect(profile).not.toHaveProperty("password_hash");
    expect(profile).not.toHaveProperty("password_salt");
  });

  it("checks passwords, and locks an address after repeated failures", () => {
    expect(failure(() => backend.signIn("owner@example.test", "wrong-password-1")).code).toBe("invalid_credentials");
    expect(failure(() => backend.signIn("nobody@example.test", PASSWORD)).code).toBe("invalid_credentials");
    // Five failures lock the address; the sixth attempt is refused even with the right password.
    for (let i = 0; i < 5; i += 1) expect(failure(() => backend.signIn("locked@example.test", "x")).code).toBe("invalid_credentials");
    expect(failure(() => backend.signIn("locked@example.test", "x")).code).toBe("too_many_attempts");
  });

  it("lets only administrators create staff accounts", () => {
    staffId = admin.fn("staff-admin", { action: "create", email: "staff@example.test", full_name: "Sam Staff", role: "staff", password: PASSWORD }).id;
    staff = backend.as(backend.signIn("staff@example.test", PASSWORD));
    expect(failure(() => staff.fn("staff-admin", { action: "create", email: "s2@example.test", full_name: "S", role: "admin", password: PASSWORD })).code).toBe(
      "42501",
    );
    expect(failure(() => admin.fn("staff-admin", { action: "create", email: "staff@example.test", full_name: "Dup", role: "staff", password: PASSWORD })).code).toBe(
      "23505",
    );
    expect(failure(() => admin.fn("staff-admin", { action: "create", email: "short@example.test", full_name: "Short", role: "staff", password: "abc" })).message).toMatch(
      /at least 10/i,
    );
  });

  it("keeps at least one active administrator, and stops staff raising their own role", () => {
    expect(failure(() => admin.update("profiles", { role: "staff" }, [eq("id", adminId)])).message).toMatch(/at least one active administrator/i);
    expect(failure(() => staff.update("profiles", { role: "admin" }, [eq("id", staffId)])).message).toMatch(/only an administrator/i);
    // Staff may update their own name, not anyone else's.
    expect(staff.update("profiles", { full_name: "Sam Staff" }, [eq("id", staffId)]).length).toBe(1);
    expect(staff.update("profiles", { full_name: "Hacked" }, [eq("id", adminId)]).length).toBe(0);
  });

  it("ends the session on sign-out, and rejects an ended session", () => {
    const token = backend.signIn("staff@example.test", PASSWORD);
    const temp = backend.as(token);
    expect(temp.auth("session").user.id).toBe(staffId);
    temp.auth("signOut");
    expect(temp.auth("session")).toBeNull();
    expect(failure(() => temp.rows("customers")).code).toBe("PGRST301");
  });

  it("changes a password with the current one and signs out other devices", () => {
    const other = backend.as(backend.signIn("staff@example.test", PASSWORD));
    expect(failure(() => staff.auth("updatePassword", { password: "new-password-77", currentPassword: "wrong" })).code).toBe("invalid_credentials");
    staff.auth("updatePassword", { password: "new-password-77", currentPassword: PASSWORD });
    expect(failure(() => other.rows("customers")).code).toBe("PGRST301");
    expect(staff.rows("customers")).toEqual([]);
    expect(staff.auth("verifyPassword", { password: "new-password-77" })).toBe(true);
    staff.auth("updatePassword", { password: PASSWORD, currentPassword: "new-password-77" });
  });
});

describe("access control", () => {
  it("lets visitors read public content but no business records", () => {
    expect(visitor.rows("business_settings").length).toBe(1);
    expect(visitor.rows("event_types").length).toBe(6);
    for (const table of ["customers", "bookings", "sales", "sale_items", "payments", "expenses", "audit_logs", "profiles", "notifications", "customer_summaries"]) {
      expect(visitor.rows(table), table).toEqual([]);
    }
    expect(failure(() => visitor.rpc("dashboard_overview")).code).toBe("42501");
    expect(failure(() => visitor.rows("sessions")).code).toBe("42501");
    expect(failure(() => visitor.insert("customers", { full_name: "X" })).code).toBe("42501");
  });

  it("never returns password hashes, even when asked", () => {
    expect(failure(() => admin.rows("profiles", { select: "id, password_hash" })).code).toBe("42501");
    expect(failure(() => admin.rows("profiles", { filters: [eq("password_hash", "x")] })).code).toBe("42501");
  });

  it("gives sales, line items and payments no direct write access, even to administrators", () => {
    expect(failure(() => admin.insert("sales", { category: "restaurant" })).code).toBe("42501");
    expect(failure(() => admin.update("sales", { total: 0 }, [eq("category", "restaurant")])).code).toBe("42501");
    expect(failure(() => admin.remove("sales", [eq("category", "restaurant")])).code).toBe("42501");
    expect(failure(() => admin.insert("payments", { method: "cash", amount: 1 })).code).toBe("42501");
    expect(failure(() => admin.remove("sale_items", [eq("description", "x")])).code).toBe("42501");
  });

  it("does not let staff set server-managed columns", () => {
    const customer = staff.insert("customers", { full_name: "Lito Lapid", phone: "0917 000 1111" });
    expect(customer.phone_digits).toBe("09170001111");
    expect(customer.created_by).toBe(staffId);
    expect(failure(() => staff.update("customers", { is_sample: true }, [eq("id", customer.id)])).code).toBe("42501");
    expect(failure(() => staff.update("bookings", { amount_paid: 1 }, [eq("status", "pending")])).code).toBe("42501");
  });

  it("keeps finances from staff: no expenses, no reports, no audit trail", () => {
    admin.insert("expenses", { category: "utilities", description: "Electricity", amount: 1500, payment_method: "cash" });
    expect(staff.rows("expenses")).toEqual([]);
    expect(staff.rows("audit_logs")).toEqual([]);
    expect(failure(() => staff.insert("expenses", { category: "utilities", description: "Water", amount: 10, payment_method: "cash" })).code).toBe("42501");
    for (const [name, args] of [
      ["dashboard_overview", {}],
      ["report_summary", { p_from: today, p_to: today }],
      ["report_payment_methods", { p_from: today, p_to: today }],
      ["load_sample_data", {}],
    ]) {
      expect(failure(() => staff.rpc(name, args)).message, name).toMatch(/administrator/i);
    }
    expect(admin.rows("expenses").length).toBe(1);
  });

  it("requires a filter for updates and deletes", () => {
    expect(failure(() => admin.update("customers", { notes: "x" }, [])).code).toBe("21000");
    expect(failure(() => admin.remove("customers", [])).code).toBe("21000");
  });
});

describe("sales, payments and refunds", () => {
  let saleId;

  it("derives totals from the line items, rounding each to the centavo", () => {
    saleId = saveSale(staff, {
      discountType: "percent",
      discountValue: 10,
      items: [
        { description: "Grilled fish", quantity: 2, unit_price: 349.5 },
        { description: "Calamansi juice", quantity: 3, unit_price: 85.25 },
        { description: "Shared platter", quantity: 0.5, unit_price: 1250.99 },
      ],
    });
    const row = sale(saleId);
    // 699.00 + 255.75 + 625.50 (625.495 rounds half up) = 1,580.25; 10% = 158.03 (158.025 rounds half up)
    expect(row.subtotal).toBe(1580.25);
    expect(row.discount_amount).toBe(158.03);
    expect(row.total).toBe(1422.22);
    expect(row.amount_paid).toBe(0);
    expect(row.balance_due).toBe(1422.22);
    expect(row.payment_status).toBe("unpaid");
    expect(row.reference).toMatch(/^TXN-\d{6}-\d{5}$/);
    expect(row.created_by).toBe(staffId);
  });

  it("rejects invalid transactions", () => {
    const tea = [{ description: "Tea", quantity: 1, unit_price: 5 }];
    expect(failure(() => saveSale(staff, { items: [] })).message).toMatch(/at least one item/i);
    expect(failure(() => saveSale(staff, { items: [{ description: " ", quantity: 1, unit_price: 5 }] })).message).toMatch(/description/i);
    expect(failure(() => saveSale(staff, { items: [{ description: "Tea", quantity: 0, unit_price: 5 }] })).message).toMatch(/quantity/i);
    expect(failure(() => saveSale(staff, { items: [{ description: "Tea", quantity: 1, unit_price: -1 }] })).message).toMatch(/price/i);
    expect(failure(() => saveSale(staff, { discountType: "percent", discountValue: 101, items: tea })).message).toMatch(/cannot exceed 100/i);
    const tomorrow = new Date(Date.parse(`${today}T00:00:00Z`) + 86400000).toISOString().slice(0, 10);
    expect(failure(() => saveSale(staff, { date: tomorrow, items: tea })).message).toMatch(/future/i);
  });

  it("caps an amount discount at the subtotal", () => {
    const id = saveSale(staff, { discountType: "amount", discountValue: 500, items: [{ description: "Coffee", quantity: 1, unit_price: 120 }] });
    const row = sale(id);
    expect(row.discount_amount).toBe(120);
    expect(row.total).toBe(0);
    expect(row.payment_status).toBe("paid");
  });

  it("tracks partial and full payments and refuses overpayment", () => {
    pay(staff, saleId, null, 500, "gcash");
    let row = sale(saleId);
    expect(row.amount_paid).toBe(500);
    expect(row.balance_due).toBe(922.22);
    expect(row.payment_status).toBe("partial");

    expect(failure(() => pay(staff, saleId, null, 922.23)).message).toMatch(/exceeds the balance due/i);
    expect(failure(() => pay(staff, saleId, null, 0)).message).toMatch(/greater than zero/i);
    expect(failure(() => pay(staff, saleId, null, 10.005)).message).toMatch(/two decimal places/i);

    pay(staff, saleId, null, 922.22, "cash");
    row = sale(saleId);
    expect(row.amount_paid).toBe(1422.22);
    expect(row.balance_due).toBe(0);
    expect(row.payment_status).toBe("paid");

    const payments = admin.rows("payments", { filters: [eq("sale_id", saleId)], order: [{ column: "created_at" }] });
    expect(payments.every((p) => /^PMT-\d{6}-\d{5}$/.test(p.reference))).toBe(true);
    expect(payments[0].received_by).toBe(staffId);
  });

  it("will not let an edit drop the total below what has been paid", () => {
    expect(failure(() => saveSale(staff, { id: saleId, items: [{ description: "Coffee", quantity: 1, unit_price: 100 }] })).message).toMatch(
      /cannot be less than the amount already paid/i,
    );
    expect(sale(saleId).total).toBe(1422.22);
    expect(admin.select("sale_items", { filters: [eq("sale_id", saleId)], count: "exact", head: true }).count).toBe(3);
  });

  it("keeps existing lines when a sale is edited, and removes dropped ones", () => {
    const id = saveSale(staff, { items: [{ description: "Soup", quantity: 1, unit_price: 150 }, { description: "Rice", quantity: 2, unit_price: 40 }] });
    const before = admin.rows("sale_items", { filters: [eq("sale_id", id)], order: [{ column: "sort_order" }] });
    saveSale(staff, {
      id,
      items: [
        { id: before[1].id, description: "Garlic rice", quantity: 3, unit_price: 45 },
        { description: "Dessert", quantity: 1, unit_price: 180 },
      ],
    });
    const after = admin.rows("sale_items", { filters: [eq("sale_id", id)], order: [{ column: "sort_order" }] });
    expect(after.map((i) => i.description)).toEqual(["Garlic rice", "Dessert"]);
    expect(after[0].id).toBe(before[1].id);
    expect(sale(id).total).toBe(315);
  });

  it("limits refunds and voids to administrators, and keeps the sale total gross", () => {
    expect(failure(() => refund(staff, saleId, null, 100)).message).toMatch(/only an administrator/i);
    expect(failure(() => refund(admin, saleId, null, 100, " ")).message).toMatch(/reason/i);
    expect(failure(() => refund(admin, saleId, null, 1422.23)).message).toMatch(/has been collected/i);
    refund(admin, saleId, null, 422.22);
    let row = sale(saleId);
    expect(row.total).toBe(1422.22);
    expect(row.amount_paid).toBe(1422.22);
    expect(row.amount_refunded).toBe(422.22);

    refund(admin, saleId, null, 1000);
    row = sale(saleId);
    expect(row.payment_status).toBe("refunded");
    expect(row.balance_due).toBe(0);
    expect(failure(() => refund(admin, saleId, null, 0.01)).message).toMatch(/has been collected/i);
  });

  it("voids an entry made in error and reopens the balance", () => {
    const id = saveSale(staff, { items: [{ description: "Banquet tray", quantity: 1, unit_price: 2000 }] });
    const paymentId = pay(staff, id, null, 2000);
    expect(failure(() => staff.rpc("void_payment", { p_payment_id: paymentId, p_reason: "Wrong sale" })).message).toMatch(/only an administrator/i);
    expect(failure(() => admin.rpc("void_sale", { p_sale_id: id, p_reason: "Entered twice" })).message).toMatch(/still holds/i);

    admin.rpc("void_payment", { p_payment_id: paymentId, p_reason: "Recorded on the wrong sale" });
    let row = sale(id);
    expect(row.amount_paid).toBe(0);
    expect(row.payment_status).toBe("unpaid");
    expect(row.balance_due).toBe(2000);
    expect(failure(() => admin.rpc("void_payment", { p_payment_id: paymentId, p_reason: "Again" })).message).toMatch(/already been voided/i);

    admin.rpc("void_sale", { p_sale_id: id, p_reason: "Entered twice" });
    row = sale(id);
    expect(row.voided_at).not.toBeNull();
    expect(row.balance_due).toBe(0);
    expect(failure(() => saveSale(staff, { id, items: [{ description: "x", quantity: 1, unit_price: 1 }] })).message).toMatch(/voided/i);
    expect(failure(() => pay(staff, id, null, 10)).message).toMatch(/voided/i);
  });

  it("refuses a payment that was already refunded from being voided", () => {
    const id = saveSale(staff, { items: [{ description: "Cake", quantity: 1, unit_price: 800 }] });
    const paymentId = pay(staff, id, null, 800);
    refund(admin, id, null, 300);
    expect(failure(() => admin.rpc("void_payment", { p_payment_id: paymentId, p_reason: "x" })).message).toMatch(/void the refund first/i);
  });
});

describe("website reservation requests", () => {
  let reference;
  const request = (overrides = {}) => {
    const r = { name: "Maria Santos", phone: "0917 555 0142", email: "Maria.Santos@example.test", type: "dining", daysAhead: 7, time: "18:30", guests: 4, ...overrides };
    const date = new Date(Date.parse(`${today}T00:00:00Z`) + r.daysAhead * 86400000).toISOString().slice(0, 10);
    return visitor.rpc("create_booking_request", {
      p_full_name: r.name,
      p_phone: r.phone,
      p_email: r.email,
      p_reservation_type: r.type,
      p_event_date: date,
      p_start_time: r.time,
      p_guest_count: r.guests,
      p_event_type_id: null,
      p_package_id: null,
      p_special_requests: "Window table if possible",
    });
  };

  it("accepts a request from a visitor and creates the customer, timeline and notification", () => {
    const result = request();
    reference = result.reference;
    expect(reference).toMatch(/^RSV-[A-Z2-9]{6}$/);
    expect(result.status).toBe("pending");
    const row = admin.rows("bookings", { filters: [eq("reference", reference)], single: "single" });
    expect(row).toMatchObject({ source: "website", status: "pending", guest_count: 4, contact_email: "maria.santos@example.test", start_time: "18:30:00" });
    const customer = admin.rows("customers", { filters: [eq("id", row.customer_id)], single: "single" });
    expect(customer.full_name).toBe("Maria Santos");
    expect(admin.rows("booking_events", { filters: [eq("booking_id", row.id), eq("type", "created")] }).length).toBe(1);
    expect(staff.rows("notifications", { filters: [eq("type", "booking_request")] }).length).toBe(1);
  });

  it("reuses the customer record for the same person", () => {
    request({ name: "Maria S.", phone: "+63 917 555 0142", email: "another@example.test", daysAhead: 9 });
    expect(admin.rows("customers", { filters: [{ column: "full_name", op: "ilike", value: "Maria%" }] }).length).toBe(1);
  });

  it("validates what visitors send", () => {
    expect(failure(() => request({ name: "M" })).message).toMatch(/full name/i);
    expect(failure(() => request({ phone: "12345" })).message).toMatch(/contact number/i);
    expect(failure(() => request({ email: "not-an-email" })).message).toMatch(/email/i);
    expect(failure(() => request({ daysAhead: -1 })).message).toMatch(/today onwards/i);
    expect(failure(() => request({ daysAhead: 800 })).message).toMatch(/two years/i);
    expect(failure(() => request({ guests: 0 })).message).toMatch(/number of guests/i);
  });

  it("shows the status only to someone who knows the reference and the contact used", () => {
    const byEmail = visitor.rpc("get_booking_status", { p_reference: reference, p_contact: "MARIA.SANTOS@example.test" });
    expect(byEmail).toMatchObject({ reference, status: "pending", guest_count: 4, quoted_total: null, balance: null });
    expect(byEmail.timeline.length).toBeGreaterThan(0);
    const byPhone = visitor.rpc("get_booking_status", { p_reference: reference.replace("RSV-", "").toLowerCase(), p_contact: "09175550142" });
    expect(byPhone.reference).toBe(reference);
    expect(visitor.rpc("get_booking_status", { p_reference: reference, p_contact: "someone@else.test" })).toBeNull();
    expect(visitor.rpc("get_booking_status", { p_reference: "RSV-ZZZZZZ", p_contact: "maria.santos@example.test" })).toBeNull();
  });

  it("lists a payment entered for the current minute after changes made earlier that minute", () => {
    const row = admin.rows("bookings", { filters: [eq("reference", reference)], single: "single" });
    admin.update("bookings", { status: "confirmed", quoted_total: 2000 }, [eq("id", row.id)]);
    // The payment form sends the time received to the minute, so it reads earlier than the confirmation.
    const paidAt = new Date(Math.floor(Date.now() / 60000) * 60000).toISOString();
    admin.rpc("record_payment", { p_sale_id: null, p_booking_id: row.id, p_amount: 500, p_method: "gcash", p_reference_no: "GC-1", p_paid_at: paidAt });
    const status = visitor.rpc("get_booking_status", { p_reference: reference, p_contact: "maria.santos@example.test" });
    expect(status.timeline.map((e) => e.type)).toEqual(["created", "status", "payment"]);
    expect(status).toMatchObject({ status: "confirmed", quoted_total: 2000, amount_paid: 500, balance: 1500 });
  });

  it("stops repeated submissions from one contact", () => {
    for (let i = 0; i < 3; i += 1) request({ daysAhead: 20 + i });
    expect(failure(() => request({ daysAhead: 30 })).message).toMatch(/already received several requests/i);
  });

  it("can be switched off", () => {
    admin.update("business_settings", { reservations_enabled: false }, [eq("id", 1)]);
    expect(failure(() => request({ email: "new@example.test", phone: "0918 000 1111" })).message).toMatch(/not being accepted/i);
    admin.update("business_settings", { reservations_enabled: true }, [eq("id", 1)]);
  });
});

describe("deposits and converting a reservation into a sale", () => {
  let bookingId;
  let customerId;

  it("lets staff create a reservation and record a deposit against it", () => {
    customerId = staff.insert("customers", { full_name: "Jose Rizal Reyes", phone: "0920 111 2222" }).id;
    const eventType = visitor.rows("event_types", { filters: [eq("slug", "weddings")], single: "single" }).id;
    const date = new Date(Date.parse(`${today}T00:00:00Z`) + 30 * 86400000).toISOString().slice(0, 10);
    bookingId = staff.insert("bookings", {
      customer_id: customerId,
      contact_name: "Jose Rizal Reyes",
      contact_phone: "0920 111 2222",
      reservation_type: "event",
      event_type_id: eventType,
      event_date: date,
      start_time: "16:00",
      guest_count: 120,
      quoted_total: 85000,
      deposit_required: 20000,
      source: "staff",
    }).id;
    pay(staff, null, bookingId, 20000, "bank_transfer");
    expect(failure(() => pay(staff, null, bookingId, 65000.01)).message).toMatch(/exceeds the remaining balance/i);
    const row = booking(bookingId);
    expect(row.reference).toMatch(/^RSV-/);
    expect(row.amount_paid).toBe(20000);
    expect(row.created_by).toBe(staffId);
    expect(admin.rows("booking_events", { filters: [eq("booking_id", bookingId), eq("type", "payment")] }).length).toBe(1);
  });

  it("only converts confirmed reservations, and only for administrators", () => {
    expect(failure(() => staff.rpc("convert_booking_to_sale", { p_booking_id: bookingId })).message).toMatch(/only an administrator/i);
    expect(failure(() => admin.rpc("convert_booking_to_sale", { p_booking_id: bookingId })).message).toMatch(/confirmed or completed/i);
  });

  it("moves the deposit onto one sale without counting anything twice", () => {
    staff.update("bookings", { status: "confirmed" }, [eq("id", bookingId)]);
    const livePayments = () => admin.rows("payments").filter((p) => !p.voided_at && p.kind === "payment");
    const before = livePayments();
    const summaryBefore = admin.rpc("report_summary", { p_from: null, p_to: null }).current;

    const saleId = admin.rpc("convert_booking_to_sale", { p_booking_id: bookingId });
    const row = sale(saleId);
    expect(row).toMatchObject({ booking_id: bookingId, customer_id: customerId, category: "event", sale_date: today });
    expect(row.total).toBe(85000);
    expect(row.amount_paid).toBe(20000);
    expect(row.balance_due).toBe(65000);
    expect(row.payment_status).toBe("partial");
    expect(booking(bookingId).sale_id).toBe(saleId);

    expect(livePayments().length).toBe(before.length);
    const summaryAfter = admin.rpc("report_summary", { p_from: null, p_to: null }).current;
    expect(summaryAfter.collected).toBe(summaryBefore.collected);
    expect(summaryAfter.gross_revenue).toBeCloseTo(summaryBefore.gross_revenue + 85000, 2);

    expect(failure(() => admin.rpc("convert_booking_to_sale", { p_booking_id: bookingId })).message).toMatch(/already been converted/i);
    expect(failure(() => pay(staff, null, bookingId, 1000)).message).toMatch(/record the payment on the transaction/i);
    pay(staff, saleId, null, 65000, "bank_transfer");
    expect(sale(saleId).payment_status).toBe("paid");
    expect(admin.rows("sales", { filters: [eq("booking_id", bookingId), { column: "voided_at", op: "is", value: null }] }).length).toBe(1);
    expect(admin.rows("booking_events", { filters: [eq("booking_id", bookingId), eq("type", "converted")] }).length).toBe(1);
  });

  it("blocks cancelling a reservation that has a sale, and deleting one with payments", () => {
    expect(failure(() => staff.update("bookings", { status: "cancelled", cancelled_reason: "Changed plans" }, [eq("id", bookingId)])).message).toMatch(
      /already has a sales transaction/i,
    );
    expect(failure(() => admin.remove("bookings", [eq("id", bookingId)])).code).toBe("23503");
  });
});

describe("reports", () => {
  it("reconcile with the underlying records", () => {
    const summary = admin.rpc("report_summary", { p_from: null, p_to: null }).current;
    const cents = (v) => Math.round(v * 100);
    const sales = admin.rows("sales").filter((s) => !s.voided_at);
    const payments = admin.rows("payments").filter((p) => !p.voided_at);
    const expenses = admin.rows("expenses");
    const sum = (rows, pick) => rows.reduce((t, r) => t + cents(pick(r)), 0) / 100;

    expect(summary.gross_revenue).toBe(sum(sales, (s) => s.total));
    expect(summary.transactions).toBe(sales.length);
    expect(summary.outstanding).toBe(sum(sales, (s) => s.balance_due));
    expect(summary.collected).toBe(sum(payments, (p) => (p.kind === "payment" ? p.amount : 0)));
    expect(summary.refunds).toBe(sum(payments, (p) => (p.kind === "refund" ? p.amount : 0)));
    expect(summary.expenses).toBe(sum(expenses, (e) => e.amount));
    expect(summary.net_profit).toBeCloseTo(summary.gross_revenue - summary.refunds - summary.expenses, 2);
    expect(summary.restaurant_revenue + summary.event_revenue + summary.other_revenue).toBeCloseTo(summary.gross_revenue, 2);
  });

  it("produce every report without error", () => {
    const overview = admin.rpc("dashboard_overview");
    expect(Object.keys(overview)).toEqual(
      expect.arrayContaining(["as_of", "today", "week", "month", "year", "all_time", "bookings", "receivables", "deposits_held", "record_counts"]),
    );
    expect(overview.today.current.gross_revenue).toBeGreaterThan(0);
    const from = new Date(Date.parse(`${today}T00:00:00Z`) - 40 * 86400000).toISOString().slice(0, 10);
    for (const bucket of ["day", "week", "month", "year"]) {
      const series = admin.rpc("report_revenue_series", { p_from: from, p_to: today, p_bucket: bucket, p_category: null });
      expect(series.length, bucket).toBeGreaterThan(0);
      expect(series.reduce((s, p) => s + p.revenue, 0), bucket).toBeCloseTo(overview.all_time.current.gross_revenue, 2);
    }
    const restaurantOnly = admin.rpc("report_revenue_series", { p_from: from, p_to: today, p_bucket: "day", p_category: "restaurant" });
    expect(restaurantOnly.every((p) => p.event === 0 && p.expenses === 0)).toBe(true);

    const methods = admin.rpc("report_payment_methods", { p_from: null, p_to: null });
    expect(methods.map((m) => m.method).sort()).toEqual(["bank_transfer", "cash", "gcash", "other"]);
    expect(methods.reduce((s, m) => s + m.collected, 0)).toBeCloseTo(overview.all_time.current.collected, 2);

    expect(admin.rpc("report_top_products", { p_from: null, p_to: null, p_limit: 5 }).length).toBeGreaterThan(0);
    expect(admin.rpc("report_menu_categories", { p_from: null, p_to: null }).length).toBeGreaterThan(0);
    expect(admin.rpc("report_expense_categories", { p_from: null, p_to: null }).length).toBe(8);
    expect(admin.rpc("report_customers", { p_from: null, p_to: null, p_limit: 10 }).length).toBeGreaterThan(0);
    expect(staff.rows("customer_summaries").length).toBeGreaterThan(0);
  });

  it("uses Monday-first weeks", () => {
    const series = admin.rpc("report_revenue_series", { p_from: "2026-12-16", p_to: "2026-12-21", p_bucket: "week" });
    expect(series.map((p) => p.bucket)).toEqual(["2026-12-14", "2026-12-21"]);
  });
});

describe("queries the website makes", () => {
  it("joins related records, including filters on an inner join", () => {
    const rows = admin.rows("sale_items", {
      select: "id, description, sales!inner(category, sale_date, voided_at)",
      filters: [
        { column: "sales.voided_at", op: "is", value: null },
        { column: "sales.category", op: "eq", value: "event" },
      ],
    });
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((r) => r.sales.category === "event" && r.sales.voided_at === null)).toBe(true);

    const detail = admin.rows("sales", {
      select: "*, customer:customers!customer_id(id, full_name), items:sale_items!sale_id(*), creator:profiles!created_by(full_name)",
      filters: [eq("category", "event")],
      limit: 1,
      single: "single",
    });
    expect(Array.isArray(detail.items)).toBe(true);
    expect(detail.customer.full_name).toBe("Jose Rizal Reyes");
    expect(detail.creator.full_name).toBe("The Owner");

    const booked = admin.rows("bookings", { select: "id, sale:sales!bookings_sale_id_fkey(id, reference)", filters: [{ column: "sale_id", op: "is", value: null }] });
    expect(booked.every((b) => b.sale === null)).toBe(true);
  });

  it("explains an ambiguous or unknown join", () => {
    expect(failure(() => admin.rows("bookings", { select: "id, sales(id)" })).code).toBe("PGRST201");
    expect(failure(() => admin.rows("bookings", { select: "id, expenses(id)" })).code).toBe("PGRST200");
    expect(failure(() => admin.rows("bookings", { select: "id, nonsense" })).code).toBe("42703");
  });

  it("filters with or-expressions, lists and JSON paths, and pages with a count", () => {
    const found = admin.rows("customers", { filters: [{ or: "full_name.ilike.%rizal%,phone_digits.ilike.%5550142%" }] });
    expect(found.map((c) => c.full_name).sort()).toEqual(["Jose Rizal Reyes", "Maria Santos"]);

    const statuses = admin.rows("sales", { filters: [{ column: "payment_status", op: "in", value: ["unpaid", "partial"] }] });
    expect(statuses.every((s) => ["unpaid", "partial"].includes(s.payment_status))).toBe(true);

    const anySale = admin.rows("sales", { limit: 1, single: "single" });
    const history = admin.rows("audit_logs", { filters: [{ or: `record_id.in.(${anySale.id}),new_data->>sale_id.eq.${anySale.id}` }] });
    expect(history.length).toBeGreaterThan(0);

    const page = admin.select("sales", { order: [{ column: "created_at", ascending: false }], range: [0, 1], count: "exact" });
    expect(page.data.length).toBe(2);
    expect(page.count).toBe(admin.rows("sales").length);

    expect(failure(() => admin.rows("sales", { filters: [eq("id", "00000000-0000-0000-0000-000000000000")], single: "single" })).code).toBe("PGRST116");
    expect(admin.rows("sales", { filters: [eq("id", "00000000-0000-0000-0000-000000000000")], single: "maybe" })).toBeNull();
  });

  it("upserts website content by key", () => {
    backend.api.handle({ op: "upsert", table: "site_content", values: { key: "home_hero", content: { title: "Bayfront Oasis", tagline: "New" } }, onConflict: "key", token: admin.token });
    expect(visitor.rows("site_content", { filters: [eq("key", "home_hero")], single: "single" }).content.tagline).toBe("New");
    const denied = backend.api.handle({ op: "upsert", table: "site_content", values: { key: "home_hero", content: {} }, onConflict: "key", token: staff.token });
    expect(denied.ok).toBe(false);
    expect(denied.error.code).toBe("42501");
  });
});

describe("stored files", () => {
  const png = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";

  it("stores website images with a public address, removable by that address", () => {
    const up = staff.storage("upload", { bucket: "media", path: "menu/one.png", base64: png, contentType: "image/png" });
    expect(up.url).toMatch(/^\/api\/files\/media-/);
    expect(failure(() => visitor.storage("upload", { bucket: "media", path: "x.png", base64: png, contentType: "image/png" })).code).toBe("42501");
    expect(failure(() => staff.storage("upload", { bucket: "media", path: "menu/bad.exe", base64: png, contentType: "application/x-msdownload" })).code).toBe("415");
    expect(staff.storage("remove", { bucket: "media", urls: [up.url] }).length).toBe(1);
  });

  it("keeps expense documents for administrators only", () => {
    admin.storage("upload", { bucket: "receipts", path: "2026/receipt.png", base64: png, contentType: "image/png" });
    expect(admin.storage("download", { bucket: "receipts", path: "2026/receipt.png" }).base64).toBe(png);
    expect(failure(() => staff.storage("download", { bucket: "receipts", path: "2026/receipt.png" })).code).toBe("42501");
  });
});

describe("audit trail", () => {
  it("records who changed what, storing only the fields that changed", () => {
    const id = staff.insert("customers", { full_name: "Ana Cruz", phone: "0919 222 3333" }).id;
    staff.update("customers", { phone: "0919 222 4444" }, [eq("id", id)]);
    const logs = admin.rows("audit_logs", { filters: [eq("table_name", "customers"), eq("record_id", id)], order: [{ column: "id" }] });
    expect(logs.map((l) => l.action)).toEqual(["insert", "update"]);
    expect(logs[1].actor_id).toBe(staffId);
    expect(logs[1].actor_name).toBe("Sam Staff");
    expect(logs[1].changed_fields).toEqual(["phone"]);
    expect(logs[1].old_data).toEqual({ phone: "0919 222 3333" });
    expect(logs[1].new_data).toEqual({ phone: "0919 222 4444" });
  });

  it("cannot be edited", () => {
    expect(failure(() => admin.remove("audit_logs", [eq("action", "insert")])).code).toBe("42501");
    expect(failure(() => admin.update("audit_logs", { action: "x" }, [eq("action", "insert")])).code).toBe("42501");
  });
});

describe("sample data", () => {
  let before;
  const counts = () => {
    const t = backend.tables();
    return Object.fromEntries(["sales", "payments", "bookings", "customers", "expenses"].map((k) => [k, (t[k] ?? []).length]));
  };

  it("loads as clearly marked sample records that visitors never see", () => {
    before = counts();
    const result = admin.rpc("load_sample_data");
    expect(result.sales).toBeGreaterThan(100);
    expect(admin.rows("business_settings", { single: "single" }).sample_data_loaded).toBe(true);

    const t = backend.tables();
    const sampleSales = new Set(t.sales.filter((s) => s.is_sample).map((s) => s.id));
    const sampleBookings = new Set(t.bookings.filter((b) => b.is_sample).map((b) => b.id));
    expect(t.payments.filter((p) => (sampleSales.has(p.sale_id) || sampleBookings.has(p.booking_id)) && !p.is_sample)).toEqual([]);
    // Derived totals stay consistent on generated records.
    const c = (v) => Math.round(v * 100);
    for (const s of t.sales) {
      const items = t.sale_items.filter((i) => i.sale_id === s.id).reduce((sum, i) => sum + c(i.line_total), 0);
      const paid = t.payments.filter((p) => p.sale_id === s.id && p.kind === "payment" && !p.voided_at).reduce((sum, p) => sum + c(p.amount), 0);
      expect(c(s.subtotal), s.reference).toBe(items);
      expect(c(s.total), s.reference).toBe(c(s.subtotal) - c(s.discount_amount));
      expect(c(s.amount_paid), s.reference).toBe(paid);
    }

    for (const table of ["products", "product_categories", "event_packages", "gallery_images", "testimonials"]) {
      expect(visitor.rows(table), table).toEqual([]);
    }
    expect(staff.rows("products").length).toBeGreaterThan(0);
    expect(failure(() => admin.rpc("load_sample_data")).message).toMatch(/already/i);
  });

  it("keeps sample reservations out of the public status lookup", () => {
    const sample = backend.tables().bookings.find((b) => b.is_sample);
    expect(visitor.rpc("get_booking_status", { p_reference: sample.reference, p_contact: sample.contact_email ?? sample.contact_phone })).toBeNull();
  });

  it("is removed completely, leaving real records untouched", () => {
    admin.rpc("clear_sample_data");
    expect(counts()).toEqual(before);
    expect(admin.rows("business_settings", { single: "single" }).sample_data_loaded).toBe(false);
    const t = backend.tables();
    for (const table of ["sales", "payments", "bookings", "customers", "expenses", "products", "product_categories", "event_packages", "gallery_images", "testimonials"]) {
      expect((t[table] ?? []).filter((r) => r.is_sample).length, table).toBe(0);
    }
  });
});
