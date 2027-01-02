// The hosting rules in vercel.json, checked against the pages the app has (src/App.tsx).
// An address that is a page must be answered with the app; anything else must fall through to
// 404.html, which Vercel serves with a real 404 status.
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { defaultSiteContent, fallbackEventTypes } from "../src/features/content/defaults.ts";
import { publicPages } from "../src/lib/seo.ts";

const root = new URL("../", import.meta.url);
const config = JSON.parse(readFileSync(new URL("vercel.json", root), "utf8"));
const manifest = JSON.parse(readFileSync(new URL("src/lib/image-manifest.json", root), "utf8"));
const rewrites = config.rewrites.map((rule) => new RegExp(`^${rule.source}$`));
const rewritten = (path) => rewrites.some((rule) => rule.test(path));

/** Pages written as their own HTML file by the build, so they need no rewrite. */
const prerendered = new Set(publicPages(defaultSiteContent, fallbackEventTypes, []).map((page) => page.path));

describe("hosting rules", () => {
  it("answers every dashboard, time clock and policy address with the app", () => {
    const pages = [
      "/admin", "/admin/login", "/admin/setup", "/admin/reservations", "/admin/reservations/4f1c", "/admin/sales",
      "/admin/sales/new", "/admin/sales/4f1c", "/admin/sales/4f1c/edit", "/admin/sales/4f1c/receipt", "/admin/customers",
      "/admin/customers/4f1c", "/admin/menu", "/admin/packages", "/admin/notifications", "/admin/account", "/admin/analytics",
      "/admin/financials", "/admin/expenses", "/admin/reports", "/admin/reports/sales-summary", "/admin/website",
      "/admin/website/gallery", "/admin/staff", "/admin/hours", "/admin/audit", "/admin/settings", "/time-clock",
      "/reservation-policy", "/privacy", "/terms",
    ];
    for (const path of pages) expect(rewritten(path), path).toBe(true);
  });

  it("has an HTML file from the build for every public page", () => {
    for (const path of ["/", "/about", "/events", "/events/weddings", "/dining", "/gallery", "/contact", "/reserve", "/reservation", "/policies"]) {
      expect(prerendered.has(path), path).toBe(true);
      expect(rewritten(path), `${path} should be served from its own file`).toBe(false);
    }
  });

  it("leaves unknown addresses to the 404 page", () => {
    for (const path of [
      "/nope", "/events/nope/more", "/admin/nope", "/admin/sales/4f1c/nope", "/admin/menu/extra", "/time-clock/extra",
      "/reserve/extra", "/assets/missing.js", "/images/missing.webp", "/administrator", "/wp-login.php",
    ]) {
      expect(rewritten(path), path).toBe(false);
    }
  });

  it("uses only patterns Vercel accepts: one group per rule, with no capturing groups inside it", () => {
    for (const rule of config.rewrites) {
      expect(rule.source, rule.source).toMatch(/^\/\((?:[^()]|\(\?[:!=][^()]*(?:\([^()]*\)[^()]*)*\))*\)$/);
      expect(rule.source.slice(2, -1)).not.toMatch(/\((?!\?)/);
    }
  });

  it("keeps the resized pictures for a year only because their names change with their content", () => {
    const long = config.headers.find((rule) => rule.source === "/images/r/(.*)");
    expect(long?.headers[0].value).toContain("immutable");
    expect(config.headers.some((rule) => /^\/images\/\(\.\*\)|^\/images\/(venue|stock|brand)/.test(rule.source))).toBe(false);
  });
});

describe("resized pictures", () => {
  const entries = Object.entries(manifest);

  it("are up to date with the originals (run `run images` after replacing a picture)", () => {
    expect(entries.length).toBeGreaterThan(0);
    for (const [src, entry] of entries) {
      const original = new URL(`public${src}`, root);
      expect(existsSync(original), `${src} is listed but missing`).toBe(true);
      // The fingerprint is of the recipe number in scripts/build-images.mjs plus the file.
      const recipe = /const RECIPE = "([^"]+)"/.exec(readFileSync(new URL("scripts/build-images.mjs", root), "utf8"))?.[1] ?? "";
      const hash = createHash("sha256").update(recipe).update(readFileSync(original)).digest("hex").slice(0, 8);
      expect(hash, `${src} has changed since its smaller copies were made`).toBe(entry.hash);
    }
  });

  it("all exist", () => {
    for (const [src, entry] of entries) {
      const stem = src.slice(src.lastIndexOf("/") + 1).replace(/\.[^.]+$/, "");
      for (const label of [...entry.widths.map(String), ...(entry.tall ?? []).map(([w]) => `t${w}`)]) {
        const file = `public/images/r/${stem}-${label}.${entry.hash}.webp`;
        expect(existsSync(new URL(file, root)), file).toBe(true);
      }
    }
  });
});
