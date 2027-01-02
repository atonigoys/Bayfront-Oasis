import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearDraft, clearSent, forgetEverything, linkChoices, openDraft, readDraft, readSent, rememberSent, writeDraft } from "./draft";
import { emptyReservation, type ReservationValues } from "./wizard";

/** A stand-in for the tab's session storage that records everything written to it. */
function fakeStorage() {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    removeItem: (key: string) => void data.delete(key),
  };
}

const filled: ReservationValues = {
  type: "event",
  date: "2027-02-14",
  time: "18:00",
  guests: "40",
  eventChoice: "weddings",
  packageId: "",
  fullName: "Ana Cruz",
  phone: "0917 555 0101",
  email: "ana@example.com",
  requests: "A table near the water, please.",
};

let storage: ReturnType<typeof fakeStorage>;

beforeEach(() => {
  storage = fakeStorage();
  vi.stubGlobal("window", { sessionStorage: storage });
  forgetEverything();
});
afterEach(() => vi.unstubAllGlobals());

const link = (query: string) => new URLSearchParams(query);

describe("the unfinished reservation request", () => {
  it("keeps every answer in memory, for Back, Forward and coming back to the form", () => {
    writeDraft(filled);
    expect(readDraft()).toEqual(filled);
    // Coming back to the form with the browser's Back button, on a plain address.
    expect(openDraft("entry-1", link(""), true)).toEqual(filled);
  });

  it("never writes the name, phone, email or requests to browser storage", () => {
    writeDraft(filled);
    const written = [...storage.data.values()].join("\n");
    for (const personal of [filled.fullName, "Ana", "Cruz", filled.phone, "0917", filled.email, "example.com", filled.requests, "water"]) {
      expect(written).not.toContain(personal);
    }
    expect(Object.keys(JSON.parse(storage.data.get("bayfront.reserve.choices") as string)).sort()).toEqual(
      ["date", "eventChoice", "guests", "packageId", "time", "type"],
    );
  });

  it("after a refresh, has what was chosen but not the contact details", () => {
    writeDraft(filled);
    forgetEverything(); // the page's memory is gone; the tab's storage is not
    expect(readDraft()).toEqual({ ...filled, fullName: "", phone: "", email: "", requests: "" });
  });

  it("removes a draft left in storage by the earlier version, which held contact details", () => {
    storage.setItem("bayfront.reserve.draft", JSON.stringify({ values: filled, step: "details" }));
    expect(readDraft()).toEqual(emptyReservation);
    expect(storage.data.has("bayfront.reserve.draft")).toBe(false);
  });

  it("is cleared, in memory and in storage, once the request is sent", () => {
    writeDraft(filled);
    clearDraft();
    expect(readDraft()).toEqual(emptyReservation);
    expect(storage.data.size).toBe(0);
    // Back to an earlier step after sending finds nothing to send again.
    expect(openDraft("entry-1", link("step=details"), true)).toEqual(emptyReservation);
  });

  it("ignores storage that is switched off or holds something unexpected", () => {
    storage.setItem("bayfront.reserve.choices", "{not json");
    expect(readDraft()).toEqual(emptyReservation);
    forgetEverything();
    storage.setItem("bayfront.reserve.choices", JSON.stringify({ type: "banquet", guests: 12, fullName: "Ana" }));
    expect(readDraft()).toEqual(emptyReservation);
    forgetEverything();
    vi.stubGlobal("window", {
      get sessionStorage(): Storage {
        throw new Error("blocked");
      },
    });
    writeDraft(filled);
    expect(readDraft()).toEqual(filled);
  });
});

describe("links to the form", () => {
  it("reads /reserve?type=dining and /reserve?type=event&event=weddings", () => {
    expect(linkChoices(link("type=dining"))).toEqual({ type: "dining", eventChoice: "", packageId: "" });
    expect(linkChoices(link("type=event&event=weddings"))).toEqual({ type: "event", eventChoice: "weddings", packageId: "" });
    expect(linkChoices(link("type=event&event=weddings&package=abc"))).toEqual({ type: "event", eventChoice: "weddings", packageId: "abc" });
    expect(linkChoices(link("package=abc"))).toEqual({ type: "event", eventChoice: "", packageId: "abc" });
    expect(linkChoices(link(""))).toBeNull();
    expect(linkChoices(link("step=details"))).toBeNull();
    expect(linkChoices(link("type=banquet"))).toBeNull();
  });

  it("sets the kind of reservation on a new request", () => {
    expect(openDraft("a", link("type=dining"), false)).toEqual({ ...emptyReservation, type: "dining" });
    forgetEverything();
    expect(openDraft("a", link("type=event&event=weddings"), false)).toEqual({ ...emptyReservation, type: "event", eventChoice: "weddings" });
  });

  it("is taken up on a first visit or a refresh too, which the browser reports as coming back", () => {
    expect(openDraft("a", link("type=dining"), true).type).toBe("dining");
  });

  it("changes only what it names and keeps everything else entered", () => {
    writeDraft(filled);
    expect(openDraft("b", link("type=dining"), false)).toEqual({ ...filled, type: "dining", eventChoice: "", packageId: "" });
    expect(openDraft("c", link("type=event&event=anniversaries"), false)).toEqual({ ...filled, eventChoice: "anniversaries" });
    // "Plan an Event" in general keeps the event already chosen.
    expect(openDraft("d", link("type=event"), false).eventChoice).toBe("anniversaries");
  });

  it("is taken up once: going Back to it does not undo what was changed afterwards", () => {
    openDraft("a", link("type=dining"), false);
    writeDraft({ ...readDraft(), type: "event", eventChoice: "weddings" });
    expect(openDraft("a", link("type=dining"), true).type).toBe("event");
    // Nor does coming Back to a link first followed before a refresh.
    expect(openDraft("z", link("type=dining"), true).type).toBe("event");
  });
});

describe("a request that has been sent", () => {
  it("keeps its confirmation in memory only, until another request is started", () => {
    const sent = {
      booking: { reference: "RSV-TEST01", status: "pending" as const, reservation_type: "event" as const, event_date: filled.date, start_time: "18:00:00", guest_count: 40, contact_name: filled.fullName, contact_email: filled.email },
      values: filled,
      event: null,
      eventPackage: null,
    };
    rememberSent(sent);
    expect(readSent()).toBe(sent);
    expect([...storage.data.values()].join("\n")).not.toContain("RSV-TEST01");
    clearSent();
    expect(readSent()).toBeNull();
  });
});
