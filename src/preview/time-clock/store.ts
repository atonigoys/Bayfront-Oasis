import * as React from "react";
import { type Shift, sampleShifts } from "./logic";

const KEY = "bayfront-time-clock-preview";

function read(): Shift[] {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "null") as Shift[] | null;
    if (Array.isArray(saved)) return saved;
  } catch {
    // Unreadable: start again with the samples.
  }
  const fresh = sampleShifts(new Date());
  localStorage.setItem(KEY, JSON.stringify(fresh));
  return fresh;
}

/** The preview's records, shared by every window open on this computer. */
export function useShifts() {
  const [shifts, setShifts] = React.useState(read);

  React.useEffect(() => {
    const sync = (event: StorageEvent) => {
      if (event.key === KEY) setShifts(read());
    };
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);

  /** Works from the latest saved records, so two open windows do not overwrite each other. */
  const update = React.useCallback((change: (shifts: Shift[]) => Shift[]) => {
    const next = change(read());
    localStorage.setItem(KEY, JSON.stringify(next));
    setShifts(next);
  }, []);

  const reset = React.useCallback(() => {
    localStorage.removeItem(KEY);
    setShifts(read());
  }, []);

  return { shifts, update, reset };
}

export function useNow(everyMs = 1000): Date {
  const [now, setNow] = React.useState(() => new Date());
  React.useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), everyMs);
    return () => window.clearInterval(timer);
  }, [everyMs]);
  return now;
}
