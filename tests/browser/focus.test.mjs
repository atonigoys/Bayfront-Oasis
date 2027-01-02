// Keyboard focus after closing the mobile menu and the gallery's photo viewer, in a real browser.
// It must go back to the button or photograph that opened them, not be left on the page body.
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { startSite } from "./site.mjs";

let site;
let page;

beforeAll(async () => {
  site = await startSite();
}, 120_000);
afterAll(() => site?.stop());
afterEach(() => page?.context().close());

/** What has the keyboard focus: its accessible label, or its tag name. */
const focused = () =>
  page.evaluate(() => {
    const element = document.activeElement;
    return element?.getAttribute("aria-label") ?? element?.tagName ?? null;
  });

describe("mobile menu", () => {
  const menuButton = () => page.getByRole("button", { name: "Open the menu" });
  const menu = () => page.getByRole("dialog", { name: "Menu" });

  async function openMenu() {
    await menuButton().click();
    await expect.poll(() => menu().isVisible()).toBe(true);
  }
  const closed = () => expect.poll(() => menu().count()).toBe(0);

  it("returns focus to the menu button when closed with Escape", async () => {
    page = await site.open({ width: 390, height: 844 });
    await page.goto(`${site.origin}/about`);
    await openMenu();
    await page.keyboard.press("Escape");
    await closed();
    await expect.poll(focused).toBe("Open the menu");
  });

  it("returns focus to the menu button when closed with its close button", async () => {
    page = await site.open({ width: 390, height: 844 });
    await page.goto(`${site.origin}/about`);
    await openMenu();
    await menu().getByRole("button", { name: "Close" }).click();
    await closed();
    await expect.poll(focused).toBe("Open the menu");
  });

  it("opened from the keyboard, closes back to the button, which still works", async () => {
    page = await site.open({ width: 390, height: 844 });
    await page.goto(`${site.origin}/about`);
    await menuButton().focus();
    await page.keyboard.press("Enter");
    await expect.poll(() => menu().isVisible()).toBe(true);
    await page.keyboard.press("Escape");
    await closed();
    await expect.poll(focused).toBe("Open the menu");
    await page.keyboard.press("Enter");
    await expect.poll(() => menu().isVisible()).toBe(true);
  });

  it("still goes to the page when a link in the menu is chosen", async () => {
    page = await site.open({ width: 390, height: 844 });
    await page.goto(`${site.origin}/about`);
    await openMenu();
    await menu().getByRole("link", { name: "Dining", exact: true }).click();
    await expect.poll(() => new URL(page.url()).pathname).toBe("/dining");
    await closed();
    await expect.poll(() => page.getByRole("heading", { level: 1 }).first().isVisible()).toBe(true);
    expect(await page.title()).toContain("Restaurant and bar");
    // The page opens at its top, and the keyboard is not left on the page body.
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    await expect.poll(focused).toBe("Open the menu");

    // And with the keyboard alone.
    await page.keyboard.press("Enter");
    await expect.poll(() => menu().isVisible()).toBe(true);
    await menu().getByRole("link", { name: "Events", exact: true }).focus();
    await page.keyboard.press("Enter");
    await expect.poll(() => new URL(page.url()).pathname).toBe("/events");
    await closed();
  });
});

describe("gallery photo viewer", () => {
  const photos = () => page.getByRole("button", { name: /^View larger: / });
  const viewer = () => page.getByRole("dialog");

  async function openGallery(size) {
    page = await site.open(size);
    await page.goto(`${site.origin}/gallery`);
    await expect.poll(() => photos().count()).toBe(5);
  }
  const closed = () => expect.poll(() => viewer().count()).toBe(0);

  it("returns focus to the photograph that opened it when closed with Escape", async () => {
    await openGallery();
    await photos().nth(2).click();
    await expect.poll(() => viewer().isVisible()).toBe(true);
    await page.keyboard.press("Escape");
    await closed();
    await expect.poll(focused).toBe("View larger: The lounge at night");
  });

  it("returns focus to the photograph when closed with its close button", async () => {
    await openGallery();
    await photos().nth(1).click();
    await expect.poll(() => viewer().isVisible()).toBe(true);
    await viewer().getByRole("button", { name: "Close the viewer" }).click();
    await closed();
    await expect.poll(focused).toBe("View larger: A birthday stage by the sea");
  });

  it("works from the keyboard alone, also after moving to other photographs", async () => {
    await openGallery({ width: 390, height: 844 });
    await photos().nth(3).focus();
    await page.keyboard.press("Enter");
    await expect.poll(() => viewer().isVisible()).toBe(true);
    await expect.poll(() => viewer().getByText("Photograph 4 of 5").isVisible()).toBe(true);
    await page.keyboard.press("ArrowRight");
    await expect.poll(() => viewer().getByText("Photograph 5 of 5").isVisible()).toBe(true);
    await page.keyboard.press("Escape");
    await closed();
    await expect.poll(focused).toBe("View larger: Table flowers");
    // The photograph can be opened again straight away.
    await page.keyboard.press("Enter");
    await expect.poll(() => viewer().isVisible()).toBe(true);
  });
});
