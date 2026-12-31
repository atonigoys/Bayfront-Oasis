// The gallery limit migration, tested on an in-memory Postgres built from the real migrations.
import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { GALLERY_LIMIT } from "../../src/lib/constants.ts";
import { createNeonDatabase } from "./neon-database.mjs";

const migration = readFileSync(new URL("../migrations/20261231001400_gallery_limit.sql", import.meta.url), "utf8");
let db;
const count = async () => Number((await db.query("select count(*) as n from public.gallery_images")).rows[0].n);
const add = (howMany) =>
  db.query(
    `insert into public.gallery_images (image_url, caption, category, sort_order)
     select '/images/test-' || n || '.webp', '', 'venue', n from generate_series(1, $1::int) as n`,
    [howMany],
  );

beforeAll(async () => {
  ({ db } = await createNeonDatabase());
  await db.exec(migration);
  await db.exec(migration); // safe to run twice
  await db.query("delete from public.gallery_images");
}, 120_000);

describe("gallery limit", () => {
  it("matches the limit the dashboard uses", () => {
    expect(GALLERY_LIMIT).toBe(100);
  });
  it("lets the gallery fill up to the limit", async () => {
    await add(GALLERY_LIMIT);
    expect(await count()).toBe(GALLERY_LIMIT);
  });
  it("refuses one more photograph, and keeps the ones already there", async () => {
    await expect(add(1)).rejects.toThrow(/up to 100 photographs/);
    expect(await count()).toBe(GALLERY_LIMIT);
  });
  it("refuses a batch that would go over, without adding part of it", async () => {
    await db.query("delete from public.gallery_images where sort_order > 95");
    await expect(add(10)).rejects.toThrow(/up to 100 photographs/);
    expect(await count()).toBe(95);
  });
  it("accepts photographs again once there is room", async () => {
    await add(5);
    expect(await count()).toBe(GALLERY_LIMIT);
  });
});
