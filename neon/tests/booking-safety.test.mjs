// The booking rules, tested on an in-memory Postgres built from the real migrations.
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { as, createNeonDatabase } from "./neon-database.mjs";

let db, staff, customer;
const one = async (sql, params = []) => (await db.query(sql, params)).rows[0];

beforeAll(async () => {
  ({ db, staff } = await createNeonDatabase());
  customer = (await one("insert into public.customers (full_name, phone) values ('Guest', '09170000000') returning id")).id;
}, 120_000);
beforeEach(() => db.exec("delete from public.bookings"));

const book = (day, start, end, { status = "confirmed", type = "event", guests = 50 } = {}) =>
  as(db, staff, () =>
    one(
      `insert into public.bookings (customer_id, contact_name, contact_phone, reservation_type, event_date, start_time, end_time, guest_count, status)
       values ($1, 'Guest', '09170000000', $2, public.business_today() + $3::int, $4, $5, $7, $6) returning id`,
      [customer, type, day, start, end, status, guests],
    ),
  );
const update = (id, set) => as(db, staff, () => db.query(`update public.bookings set ${set} where id = $1`, [id]));
const request = (n, { day = 30, time = "18:00", type = "event" } = {}) =>
  as(db, null, () =>
    one("select public.create_booking_request($1, $2, $3, $4, public.business_today() + $5::int, $6, 20) as r", [
      "Guest " + n, "0917000" + (1000 + n), "g" + n + "@example.test", type, day, time,
    ]),
  );
const TAKEN = /already booked/;

describe("one event at a time", () => {
  it("refuses an overlapping confirmed event and names the one in the way", async () => {
    await book(10, "17:00", "22:00");
    await expect(book(10, "21:00", "23:00")).rejects.toThrow(/already booked at that time: RSV-\w+ for Guest .* 5:00 PM to 10:00 PM/);
  });
  it("allows events that follow one another on the same day", async () => {
    await book(10, "09:00", "13:00");
    await book(10, "13:00", "17:00");
  });
  it("holds the venue until midnight when there is no end time", async () => {
    await book(10, "17:00", null);
    await expect(book(10, "22:00", "23:00")).rejects.toThrow(TAKEN);
    await book(11, "09:00", "12:00");
  });
  it("counts events that run past midnight", async () => {
    await book(10, "20:00", "02:00");
    await expect(book(11, "01:00", "05:00")).rejects.toThrow(TAKEN);
    await book(11, "02:00", "05:00");
  });
  it("checks when a request is confirmed, moved, or turned into an event", async () => {
    await book(10, "17:00", "22:00");
    const pending = await book(10, "18:00", "21:00", { status: "pending" });
    await expect(update(pending.id, "status = 'confirmed'")).rejects.toThrow(TAKEN);
    const other = await book(12, "18:00", "21:00");
    await expect(update(other.id, "event_date = public.business_today() + 10")).rejects.toThrow(TAKEN);
    const table = await book(10, "18:00", "20:00", { type: "dining" });
    await expect(update(table.id, "reservation_type = 'event'")).rejects.toThrow(TAKEN);
  });
  it("frees the time when the event is cancelled", async () => {
    const first = await book(10, "17:00", "22:00");
    await update(first.id, "status = 'cancelled'");
    await book(10, "17:00", "22:00");
    await expect(update(first.id, "status = 'confirmed'")).rejects.toThrow(TAKEN);
  });
  it("leaves tables and other edits alone", async () => {
    const event = await book(10, "17:00", "22:00");
    await book(10, "18:00", "20:00", { type: "dining" });
    await book(10, "18:00", "20:00", { type: "dining" });
    await update(event.id, "guest_count = 60");
  });
});

describe("events that take the whole venue", () => {
  const table = { type: "dining", guests: 4 };
  it("refuses tables from 100 guests, and allows them below", async () => {
    await book(10, "17:00", "22:00", { guests: 100 });
    await expect(book(10, "18:00", null, table)).rejects.toThrow(/whole venue is reserved.*5:00 PM to 10:00 PM/);
    await book(11, "17:00", "22:00", { guests: 99 });
    await book(11, "18:00", null, table);
  });
  it("leaves tables before and after the event alone", async () => {
    await book(10, "17:00", "22:00", { guests: 150 });
    await book(10, "12:00", null, table);
    await book(10, "15:00", "17:00", table);
    await book(10, "22:00", null, table);
    await expect(book(10, "16:00", "18:00", table)).rejects.toThrow(/whole venue/);
  });
  it("asks for confirmed tables to be moved first", async () => {
    const t = await book(10, "18:00", null, table);
    await expect(book(10, "17:00", "22:00", { guests: 100 })).rejects.toThrow(/table is already confirmed.*Move or cancel/);
    const small = await book(10, "17:00", "22:00", { guests: 50 });
    await expect(update(small.id, "guest_count = 100")).rejects.toThrow(/table is already confirmed/);
    await update(t.id, "status = 'cancelled'");
    await update(small.id, "guest_count = 100");
  });
  it("refuses website table requests, without naming the customer", async () => {
    await book(30, "17:00", "22:00", { guests: 100 });
    const error = await request(1, { type: "dining" }).catch((e) => e);
    expect(error.message).toBe("The whole venue is reserved for a private event at that date and time. Please choose another date or time.");
    await request(1, { type: "dining", time: "12:00" });
  });
});

describe("a missing end time", () => {
  it("is explained when it causes the refusal, and adding one resolves it", async () => {
    await book(10, "17:00", "22:00");
    const morning = await book(10, "10:00", null, { status: "pending" });
    await expect(update(morning.id, "status = 'confirmed'")).rejects.toThrow(/no end time.*add an end time/);
    await update(morning.id, "end_time = '14:00'");
    await update(morning.id, "status = 'confirmed'");
  });
  it("points to the other event when that one has no end time", async () => {
    await book(10, "10:00", null);
    await expect(book(10, "17:00", "22:00")).rejects.toThrow(/to midnight \(no end time set\).*add its end time first/);
  });
  it("is not mentioned when it is not the cause", async () => {
    await book(10, "17:00", "22:00");
    const error = await book(10, "18:00", null).catch((e) => e);
    expect(error.message).toMatch(TAKEN);
    expect(error.message).not.toMatch(/end time/);
  });
});

describe("editing a reservation", () => {
  it("saves every kind of change and records it in the history", async () => {
    const b = await book(10, "17:00", "22:00");
    await update(b.id, "event_date = event_date + 1, start_time = '16:00', guest_count = 60, quoted_total = 5000, deposit_required = 1000, contact_name = 'New name'");
    const entry = await one("select description from public.booking_events where booking_id = $1 and type = 'updated'", [b.id]);
    expect(entry.description).toBe("Updated date, time, number of guests, quoted total, required deposit, contact details");
  });
});

describe("website requests", () => {
  it("refuses an event when the venue is taken, but not a table", async () => {
    await book(30, "17:00", "22:00");
    await expect(request(1)).rejects.toThrow(TAKEN);
    await request(1, { type: "dining" });
    await request(2, { time: "10:00" });
  });
  it("refuses a time that has passed today", async () => {
    await expect(request(1, { day: 0, time: "00:00", type: "dining" })).rejects.toThrow(/already passed/);
  });
  it("accepts only 10:00 AM to 9:00 PM, in half hours", async () => {
    for (const time of ["03:00", "09:30", "21:30"]) await expect(request(1, { time, type: "dining" })).rejects.toThrow(/10:00 AM to 9:00 PM/);
    for (const time of ["10:15", "18:00:01"]) await expect(request(1, { time, type: "dining" })).rejects.toThrow(/half hour/);
    await request(1, { time: "10:00", type: "dining" });
    await request(2, { time: "12:30", type: "dining" });
    await request(3, { time: "21:00", type: "dining" });
  });
  it("refuses the same request twice", async () => {
    await request(1);
    await expect(request(1)).rejects.toThrow(/already have your request/);
  });
  it("stops a flood that uses different contacts", async () => {
    for (let n = 0; n < 20; n++) await request(n);
    await expect(request(99)).rejects.toThrow(/many requests/);
  });
});
