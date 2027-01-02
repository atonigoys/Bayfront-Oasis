// The reservation form in a real browser: Back and Forward between the steps, the request kept
// while the guest is elsewhere, nothing personal stored, and no way to send a request twice.
// The backend is faked (see site.mjs): no reservation is ever really sent.
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { startSite } from "./site.mjs";

let site;
let page;

const guest = { name: "Ana Maria Cruz", phone: "0917 555 0142", email: "ana.cruz+test@example.com", requests: "A table near the water, please." };

beforeAll(async () => {
  site = await startSite();
}, 120_000);
afterAll(() => site?.stop());
afterEach(async () => {
  await page?.context().close();
  site.sent.length = 0;
  site.addresses.length = 0;
});

const stepHeading = (name) => page.getByRole("heading", { level: 2, name });
const step = () => new URL(page.url()).searchParams.get("step");
const next = () => page.getByRole("button", { name: "Continue" }).click();

async function chooseDateTimeGuests(guests = "4") {
  await expect.poll(() => stepHeading("When, and for how many?").isVisible()).toBe(true);
  await page.getByLabel("Preferred date").click();
  await page.getByRole("button", { name: "Next month" }).click();
  await page.locator("[data-day]:not([disabled])").nth(9).click();
  await page.getByLabel("Preferred time").click();
  await page.locator('[data-time="18:00"]').click();
  await page.getByLabel("Number of guests").fill(guests);
}

async function fillDetails() {
  await expect.poll(() => stepHeading("Your details").isVisible()).toBe(true);
  await page.getByLabel("Full name").fill(guest.name);
  await page.getByLabel("Contact number").fill(guest.phone);
  await page.getByLabel("Email").fill(guest.email);
  await page.getByLabel(/Additional requests/).fill(guest.requests);
}

/** From a fresh form to the filled-in details step of a table reservation. */
async function reachDetails({ open = true } = {}) {
  if (open) await page.goto(`${site.origin}/reserve`);
  await page.getByRole("radio", { name: /A table at the restaurant/ }).check();
  await next();
  await chooseDateTimeGuests();
  await next();
  await fillDetails();
}

describe("reservation form: browser history", () => {
  it("makes each step a history entry, and Back and Forward keep everything entered", async () => {
    page = await site.open();
    await reachDetails();
    expect(step()).toBe("details");

    await page.goBack();
    await expect.poll(step).toBe("when");
    await expect(stepHeading("When, and for how many?").isVisible()).resolves.toBe(true);
    expect(await page.getByLabel("Number of guests").inputValue()).toBe("4");
    expect(await page.getByLabel("Preferred time").textContent()).toContain("6:00 PM");

    await page.goBack();
    await expect.poll(step).toBe(null);
    expect(await page.getByRole("radio", { name: /A table at the restaurant/ }).isChecked()).toBe(true);

    await page.goForward();
    await page.goForward();
    await expect.poll(step).toBe("details");
    // This is the step that used to come back empty.
    expect(await page.getByLabel("Full name").inputValue()).toBe(guest.name);
    expect(await page.getByLabel("Contact number").inputValue()).toBe(guest.phone);
    expect(await page.getByLabel("Email").inputValue()).toBe(guest.email);
    expect(await page.getByLabel(/Additional requests/).inputValue()).toBe(guest.requests);
  });

  it("keeps the request when the guest leaves the form and comes back in the same tab", async () => {
    page = await site.open();
    await page.goto(`${site.origin}/about`);
    await page.getByRole("banner").getByRole("link", { name: "Reserve", exact: true }).click();
    await expect.poll(() => new URL(page.url()).pathname).toBe("/reserve");
    await reachDetails({ open: false });

    // Back past the start of the form, to the page before it, then Forward into the form again.
    await page.goBack();
    await page.goBack();
    await page.goBack();
    await expect.poll(() => new URL(page.url()).pathname).toBe("/about");
    await page.goForward();
    await expect.poll(() => new URL(page.url()).pathname).toBe("/reserve");
    await page.goForward();
    await page.goForward();
    await expect.poll(step).toBe("details");
    expect(await page.getByLabel("Full name").inputValue()).toBe(guest.name);
    expect(await page.getByLabel("Email").inputValue()).toBe(guest.email);

    // And by a link: the form picks up where it was left.
    await page.getByRole("link", { name: "Gallery", exact: true }).first().click();
    await expect.poll(() => new URL(page.url()).pathname).toBe("/gallery");
    await page.goBack();
    await expect.poll(step).toBe("details");
    expect(await page.getByLabel("Contact number").inputValue()).toBe(guest.phone);
  });

  it("keeps the name, phone, email and requests out of browser storage and out of the address", async () => {
    page = await site.open();
    await reachDetails();
    await next();
    await expect.poll(step).toBe("review");

    const stored = await page.evaluate(() => JSON.stringify([{ ...sessionStorage }, { ...localStorage }, document.cookie]));
    const addresses = site.addresses.join("\n");
    for (const personal of [guest.name, "Cruz", guest.phone, "5550142", "555 0142", guest.email, "ana.cruz", "example.com", guest.requests, "near the water"]) {
      expect(stored, `"${personal}" was written to browser storage`).not.toContain(personal);
      expect(decodeURIComponent(addresses), `"${personal}" was put in the address`).not.toContain(personal);
    }
    // What was chosen is kept for a refresh; nothing else.
    expect(stored).toContain("dining");
  });

  it("after a refresh keeps what was chosen, and asks for the contact details again", async () => {
    page = await site.open();
    await reachDetails();
    await next();
    await expect.poll(step).toBe("review");

    await page.reload();
    // The contact details were only in memory, so the form goes back to them.
    await expect.poll(step).toBe("details");
    expect(await page.getByLabel("Full name").inputValue()).toBe("");
    expect(await page.getByLabel("Email").inputValue()).toBe("");
    // The review's place in the history now shows the details; the step before that is the details too.
    await page.goBack();
    await page.goBack();
    await expect.poll(step).toBe("when");
    expect(await page.getByLabel("Number of guests").inputValue()).toBe("4");
  });

  it("clears the request once it is sent, and Back cannot send it again", async () => {
    page = await site.open();
    await reachDetails();
    await next();
    await expect.poll(step).toBe("review");

    const send = page.getByRole("button", { name: "Send reservation request" });
    // Two quick presses and the Enter key: one request.
    await send.click();
    await send.click({ force: true }).catch(() => {});
    await page.keyboard.press("Enter").catch(() => {});
    await expect.poll(() => page.getByRole("heading", { level: 1, name: "Your request has been received" }).isVisible()).toBe(true);
    // The reference is drawn a moment after the heading, so it is waited for as well.
    await expect.poll(() => page.getByText("RSV-TEST01").isVisible()).toBe(true);
    expect(site.sent).toHaveLength(1);
    expect(site.sent[0]).toMatchObject({ p_full_name: guest.name, p_email: guest.email, p_reservation_type: "dining", p_guest_count: 4, p_start_time: "18:00" });
    expect(step()).toBe("sent");

    // Back from the confirmation: an empty form at its first step, with nothing to send.
    await page.goBack();
    await expect.poll(() => stepHeading("What would you like to reserve?").isVisible()).toBe(true);
    expect(await page.getByRole("radio", { name: /A table at the restaurant/ }).isChecked()).toBe(false);
    expect(await page.getByRole("button", { name: "Send reservation request" }).count()).toBe(0);
    const stored = await page.evaluate(() => JSON.stringify([{ ...sessionStorage }, { ...localStorage }]));
    expect(stored).not.toContain("dining");

    // Further back, through the steps that were filled in: still empty, still the first step.
    await page.goBack();
    await expect.poll(() => stepHeading("What would you like to reserve?").isVisible()).toBe(true);
    expect(await page.getByLabel("Full name").count()).toBe(0);

    // Forward again shows the confirmation with its reference, without sending anything.
    await page.goForward();
    await page.goForward();
    await expect.poll(() => page.getByText("RSV-TEST01").isVisible()).toBe(true);
    expect(site.sent).toHaveLength(1);

    // "Make another request" starts clean.
    await page.getByRole("button", { name: "Make another request" }).click();
    await expect.poll(() => stepHeading("What would you like to reserve?").isVisible()).toBe(true);
    await page.goBack();
    await expect.poll(() => stepHeading("What would you like to reserve?").isVisible()).toBe(true);
    expect(await page.getByText("RSV-TEST01").count()).toBe(0);
    expect(site.sent).toHaveLength(1);
  });

  it("the form's own Back button and the browser's agree", async () => {
    page = await site.open();
    await reachDetails();
    await page.getByRole("button", { name: "Back", exact: true }).click();
    await expect.poll(step).toBe("when");
    // The form's Back went back in the history, so Forward returns to the details.
    await page.goForward();
    await expect.poll(step).toBe("details");
    expect(await page.getByLabel("Full name").inputValue()).toBe(guest.name);
  });
});

describe("reservation form: links that name what to reserve", () => {
  it("/reserve?type=dining opens on the date with a table chosen", async () => {
    page = await site.open();
    await page.goto(`${site.origin}/reserve?type=dining`);
    await expect.poll(() => stepHeading("When, and for how many?").isVisible()).toBe(true);
    await chooseDateTimeGuests("2");
    await next();
    await expect.poll(step).toBe("details");
    await page.getByRole("button", { name: "Back", exact: true }).click();
    await page.getByRole("button", { name: "Back", exact: true }).click();
    await expect.poll(() => stepHeading("What would you like to reserve?").isVisible()).toBe(true);
    expect(await page.getByRole("radio", { name: /A table at the restaurant/ }).isChecked()).toBe(true);
  });

  it("/reserve?type=event&event=weddings opens on the date with the wedding chosen", async () => {
    page = await site.open();
    await page.goto(`${site.origin}/reserve?type=event&event=weddings`);
    await chooseDateTimeGuests("80");
    await next();
    await expect.poll(() => stepHeading("About your event").isVisible()).toBe(true);
    await expect.poll(() => page.getByRole("radio", { name: /Weddings/ }).isChecked()).toBe(true);
    await next();
    await fillDetails();
    await next();
    await page.getByRole("button", { name: "Send reservation request" }).click();
    await expect.poll(() => site.sent.length).toBe(1);
    expect(site.sent[0]).toMatchObject({ p_reservation_type: "event", p_event_type_id: "11111111-1111-4111-8111-111111111111", p_guest_count: 80 });
  });

  it("a link followed while the form is open changes the kind of reservation and keeps the rest", async () => {
    page = await site.open({ width: 390, height: 844 });
    await page.goto(`${site.origin}/reserve?type=dining`);
    await chooseDateTimeGuests("6");
    await page.getByRole("button", { name: "Open the menu" }).click();
    await page.getByRole("dialog").getByRole("link", { name: "Plan an Event" }).click();
    await expect.poll(() => new URL(page.url()).searchParams.get("type")).toBe("event");
    await expect.poll(() => page.getByLabel("Number of guests").inputValue()).toBe("6");
    await next();
    await expect.poll(() => stepHeading("About your event").isVisible()).toBe(true);
  });
});

describe("reservation form: number of guests and email", () => {
  it("keeps what was typed for the number of guests and says what is wrong", async () => {
    page = await site.open();
    await page.goto(`${site.origin}/reserve?type=dining`);
    await chooseDateTimeGuests("2.5");
    const guests = page.getByLabel("Number of guests");
    const cases = [
      ["2.5", "Enter a whole number of guests."],
      ["-5", "Enter a whole number of guests."],
      ["0", "Enter the number of guests."],
      ["2001", "For more than 2,000 guests, please contact us directly."],
    ];
    for (const [typed, message] of cases) {
      await guests.fill(typed);
      await next();
      await expect.poll(() => page.getByText(message, { exact: true }).isVisible(), { message: typed }).toBe(true);
      expect(await guests.inputValue(), "the entry must not be changed").toBe(typed);
      expect(step()).not.toBe("details");
    }
    await guests.fill("25");
    await next();
    await expect.poll(step).toBe("details");
  });

  it("refuses an email address with a malformed domain and accepts ordinary ones", async () => {
    page = await site.open();
    await reachDetails();
    const email = page.getByLabel("Email");
    for (const typed of ["x@y..com", "x@.com", "x@y"]) {
      await email.fill(typed);
      await next();
      await expect.poll(() => page.getByText("Enter a valid email address.", { exact: true }).isVisible(), { message: typed }).toBe(true);
      expect(step()).toBe("details");
    }
    await email.fill("ana+table@mail.example.com.ph");
    await next();
    await expect.poll(step).toBe("review");
    expect(site.sent).toHaveLength(0);
  });
});

describe("browser tests are sealed off", () => {
  it("made no request to a real server", () => {
    // Anything other than this computer and the faked backend is blocked and listed here.
    expect(site.blocked.filter((url) => !/fonts\.|google|gstatic/.test(url))).toEqual([]);
  });
});
