// The brand copy migration and the headlines that followed it, tested on an in-memory Postgres built from the real migrations.
import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { defaultSiteContent, mergeContent } from "../../src/features/content/defaults.ts";
import { createNeonDatabase } from "./neon-database.mjs";

const migration = readFileSync(new URL("../migrations/20261230001300_brand_copy.sql", import.meta.url), "utf8");
const headlines = readFileSync(new URL("../migrations/20270102001600_headlines.sql", import.meta.url), "utf8");
let db;
const content = async (key) => (await db.query("select content from public.site_content where key = $1", [key])).rows[0].content;

beforeAll(async () => {
  ({ db } = await createNeonDatabase());
  // One line the business has already rewritten: it must survive.
  await db.query(`update public.site_content set content = jsonb_set(content, '{heading}', '"Our own gallery title"') where key = 'gallery_intro'`);
  await db.exec(migration);
  await db.exec(migration); // safe to run twice
  await db.exec(headlines);
  await db.exec(headlines); // safe to run twice
}, 120_000);

describe("brand copy", () => {
  it("gives untouched sections the same wording as the website's built-in text", async () => {
    for (const key of ["home_hero", "home_intro", "about", "events_intro", "dining_intro", "contact_intro"]) {
      // As the website shows it: fields that are not stored, and button labels the website has
      // since renamed, are filled in from the built-in text.
      const shown = mergeContent(key, await content(key));
      for (const [field, value] of Object.entries(defaultSiteContent[key])) {
        if (field === "title") continue; // the name is spelled out in the seed, not taken from the brand constant
        expect(shown[field] ?? null, `${key}.${field}`).toEqual(value ?? null);
      }
    }
  });
  it("leaves wording the business has changed", async () => {
    const gallery = await content("gallery_intro");
    expect(gallery.heading).toBe("Our own gallery title");
    expect(gallery.body).toBe(defaultSiteContent.gallery_intro.body);
  });
});
