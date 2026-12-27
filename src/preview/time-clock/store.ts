import * as React from "react";
import { type Employee, SAMPLE_EMPLOYEES, type Shift, sampleShifts } from "./logic";

const KEY = "bayfront-time-clock-preview-2";

interface Saved {
  employees: Employee[];
  shifts: Shift[];
}

function read(): Saved {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "null") as Saved | null;
    if (Array.isArray(saved?.employees) && Array.isArray(saved?.shifts)) return saved;
  } catch {
    // Unreadable: start again with the samples.
  }
  return write({ employees: SAMPLE_EMPLOYEES, shifts: sampleShifts(new Date()) });
}

function write(next: Saved): Saved {
  localStorage.setItem(KEY, JSON.stringify(next));
  return next;
}

/** The preview's records, shared by every window open on this computer. */
export function usePreviewData() {
  const [data, setData] = React.useState(read);

  React.useEffect(() => {
    const sync = (event: StorageEvent) => {
      if (event.key === KEY) setData(read());
    };
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);

  // Changes start from the latest saved records, so two open windows do not overwrite each other.
  const update = React.useCallback((change: (shifts: Shift[]) => Shift[]) => {
    const latest = read();
    setData(write({ ...latest, shifts: change(latest.shifts) }));
  }, []);

  const saveEmployees = React.useCallback((employees: Employee[]) => setData(write({ ...read(), employees })), []);

  const reset = React.useCallback(() => {
    localStorage.removeItem(KEY);
    setData(read());
  }, []);

  return { ...data, update, saveEmployees, reset };
}

export function useNow(everyMs = 1000): Date {
  const [now, setNow] = React.useState(() => new Date());
  React.useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), everyMs);
    return () => window.clearInterval(timer);
  }, [everyMs]);
  return now;
}
