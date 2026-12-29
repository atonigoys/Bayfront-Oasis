import { focusManager, QueryClient, QueryObserver } from "@tanstack/react-query";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { IDLE_AFTER_MS, watchActivity } from "./activity";

// TanStack Query refreshes on a timer only when it finds a window as it loads.
vi.hoisted(() => vi.stubGlobal("window", new EventTarget()));

const page = Object.assign(new EventTarget(), { visibilityState: "visible" });
const touch = () => window.dispatchEvent(new Event("pointerdown"));

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("window", new EventTarget());
  vi.stubGlobal("document", page);
  page.visibilityState = "visible";
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("stops when left alone, and starts again when touched", () => {
  const report = vi.fn();
  const stop = watchActivity(report);
  expect(report).toHaveBeenLastCalledWith(true);
  vi.advanceTimersByTime(IDLE_AFTER_MS - 1000);
  touch();
  vi.advanceTimersByTime(IDLE_AFTER_MS - 1000);
  expect(report).toHaveBeenLastCalledWith(true);
  vi.advanceTimersByTime(1000);
  expect(report).toHaveBeenLastCalledWith(false);
  touch();
  expect(report).toHaveBeenLastCalledWith(true);
  stop();
});

it("stops at once when the page is hidden", () => {
  const report = vi.fn();
  const stop = watchActivity(report);
  page.visibilityState = "hidden";
  page.dispatchEvent(new Event("visibilitychange"));
  expect(report).toHaveBeenLastCalledWith(false);
  stop();
});

it("lets the database rest while a page that refreshes itself is left open", async () => {
  const client = new QueryClient();
  client.mount();
  focusManager.setEventListener(watchActivity);
  const ask = vi.fn(async () => "data");
  const stop = new QueryObserver(client, { queryKey: ["board"], queryFn: ask, refetchInterval: 30_000, staleTime: 0 }).subscribe(() => {});
  await vi.advanceTimersByTimeAsync(IDLE_AFTER_MS);
  const whileInUse = ask.mock.calls.length;
  expect(whileInUse).toBeGreaterThan(5);
  await vi.advanceTimersByTimeAsync(3_600_000);
  expect(ask.mock.calls.length).toBe(whileInUse);
  touch();
  await vi.advanceTimersByTimeAsync(0);
  expect(ask.mock.calls.length).toBe(whileInUse + 1);
  stop();
  client.unmount();
});
