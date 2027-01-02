// The email check on website reservation requests, tested on an in-memory Postgres built from the real migrations.
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { as, createNeonDatabase } from "./neon-database.mjs";

let db;
let n = 0;

beforeAll(async () => {
  ({ db } = await createNeonDatabase());
}, 120_000);
beforeEach(() => db.exec("delete from public.bookings"));

/** Sends a website request as a visitor, each with its own phone number so only the email differs. */
const request = (email) =>
  as(db, null, async () => {
    n += 1;
    const result = await db.query(
      "select public.create_booking_request($1, $2, $3, 'dining', public.business_today() + 30, '18:00', 2) as r",
      ["Guest " + n, "0917555" + (1000 + n), email],
    );
    return result.rows[0].r;
  });

describe("email address on a website reservation request", () => {
  it.each(["x@y..com", "x@.com", "x@y.com.", "x@y", "x@-y.com", "x@y-.com", "x@y.c", "x@y_z.com", "x@y.1com", "x y@z.com", "x@@y.com", ""])(
    "refuses %j",
    async (email) => {
      await expect(request(email)).rejects.toThrow("Please enter a valid email address.");
    },
  );

  it.each(["ana@example.com", "ana+bayfront@example.com", "ana.cruz@mail.example.com.ph", "ANA@Example.COM", "a@b-c.io", "ana@xn--bcher-kva.example"])(
    "accepts %j",
    async (email) => {
      const result = await request(email);
      expect(result.reference).toMatch(/^RSV-/);
      expect(result.contact_email).toBe(email.toLowerCase());
    },
  );

  it("refuses an address longer than 254 characters", async () => {
    await expect(request("a".repeat(250) + "@example.com")).rejects.toThrow("Please enter a valid email address.");
  });
});
