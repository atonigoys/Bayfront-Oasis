import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The real Neon client with a pretend network, so an update to the library that changes how it reports failures is noticed.
const respond = vi.fn<() => Response>();

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

async function loadDb() {
  return (await import("./db")).db;
}

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv("VITE_NEON_URL", "https://ep-test.region.example.invalid/neondb");
  vi.stubGlobal("fetch", async () => respond());
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  respond.mockReset();
});

const failures: [string, () => Response][] = [
  ["offline", () => { throw new TypeError("Failed to fetch"); }],
  ["server error", () => json({ message: "boom" }, 500)],
  ["too many requests", () => json({ message: "Too many requests" }, 429)],
];

describe("checking who is signed in", () => {
  it.each(failures)("reports an error, not a sign-out, when the check fails: %s", async (_name, reply) => {
    respond.mockImplementation(reply);
    const { data, error } = await (await loadDb()).auth.getSession();
    expect(data.session).toBeNull();
    expect(error).not.toBeNull();
  });

  it.each(failures)("does not announce a sign-out when the check fails: %s", async (_name, reply) => {
    respond.mockImplementation(reply);
    const db = await loadDb();
    const listener = vi.fn();
    db.auth.onAuthStateChange(listener);
    await vi.waitFor(() => expect(respond).toHaveBeenCalled());
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(listener).not.toHaveBeenCalled();
  });

  it("reports nobody, without an error, when nobody is signed in", async () => {
    respond.mockImplementation(() => json(null));
    expect(await (await loadDb()).auth.getSession()).toEqual({ data: { session: null }, error: null });
  });

  it("treats a refused sign-in as signed out", async () => {
    respond.mockImplementation(() => json({ message: "Unauthorized" }, 401));
    expect(await (await loadDb()).auth.getSession()).toEqual({ data: { session: null }, error: null });
  });

  it("signs out other devices, and says so when it could not", async () => {
    const db = await loadDb();
    respond.mockImplementation(() => json({ status: true }));
    expect(await db.auth.signOutOtherDevices()).toEqual({ error: null });
    respond.mockImplementation(() => json({ message: "boom" }, 500));
    expect((await db.auth.signOutOtherDevices()).error).not.toBeNull();
  });

  it("still announces a real sign-out", async () => {
    respond.mockImplementation(() => json({ success: true }));
    const db = await loadDb();
    const listener = vi.fn();
    db.auth.onAuthStateChange(listener);
    await db.auth.signOut();
    expect(listener).toHaveBeenCalledWith("SIGNED_OUT", null);
  });
});
