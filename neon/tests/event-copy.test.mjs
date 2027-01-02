// The event copy migration, tested on an in-memory Postgres built from the real migrations.
import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { fallbackEventTypes } from "../../src/features/content/defaults.ts";
import { createNeonDatabase } from "./neon-database.mjs";

const migration = readFileSync(new URL("../migrations/20270102001700_event_copy.sql", import.meta.url), "utf8");
const liveBirthday =
  "Make every birthday a special occasion worth celebrating. Whether it's an intimate gathering with loved ones or a grand celebration with family and friends, enjoy memorable moments, delightful food, and a beautiful setting by the bay. Let us make your special day truly unforgettable.";
const untouched = "slug, name, image_url, min_guests, max_guests, is_published, sort_order";

let db;
let before;
const events = async (columns = "*") => (await db.query(`select ${columns} from public.event_types order by sort_order, name`)).rows;
const event = async (slug) => (await db.query("select * from public.event_types where slug = $1", [slug])).rows[0];

beforeAll(async () => {
  ({ db } = await createNeonDatabase());
  // As on the live site: the birthday description was rewritten in the dashboard.
  await db.query("update public.event_types set description = $1 where slug = 'birthday-celebrations'", [liveBirthday]);
  // One line the business has rewritten since: it must survive.
  await db.query("update public.event_types set summary = 'Our own words for anniversaries.' where slug = 'anniversaries'");
  before = await events(untouched);
  await db.exec(migration);
  await db.exec(migration); // safe to run twice
}, 120_000);

describe("event copy", () => {
  it("gives every kind of event the same wording as the website's built-in text", async () => {
    for (const expected of fallbackEventTypes) {
      const stored = await event(expected.slug);
      expect(stored.description, `${expected.slug} description`).toBe(expected.description);
      if (expected.slug !== "anniversaries") expect(stored.summary, `${expected.slug} summary`).toBe(expected.summary);
    }
  });
  it("replaces the birthday description the live site holds", async () => {
    expect((await event("birthday-celebrations")).description).toBe(
      "Bring family and friends together for good food by the bay. Tell us who's celebrating and how many are coming, and we'll help with the rest.",
    );
  });
  it("keeps the Family Celebrations summary", async () => {
    expect((await event("family-celebrations")).summary).toBe("Reunions, christenings, graduations and homecomings.");
  });
  it("leaves wording the business has changed", async () => {
    expect((await event("anniversaries")).summary).toBe("Our own words for anniversaries.");
  });
  it("changes nothing but the summary and the description", async () => {
    expect(await events(untouched)).toEqual(before);
    expect(await events("slug")).toHaveLength(6);
  });
});
