import * as React from "react";
import { useLocation } from "react-router";

export type Theme = "light" | "dark";

/** Also read by the small script in index.html, which avoids a light flash while the page loads. */
export const THEME_KEY = "bayfront-theme";

const listeners = new Set<() => void>();
let current: Theme = read();

function read(): Theme {
  try {
    return localStorage.getItem(THEME_KEY) === "dark" ? "dark" : "light";
  } catch {
    return "light";
  }
}

function subscribe(listener: () => void) {
  // Other open tabs follow the change.
  const onStorage = (event: StorageEvent) => {
    if (event.key !== null && event.key !== THEME_KEY) return;
    current = read();
    listener();
  };
  listeners.add(listener);
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

export function setTheme(theme: Theme) {
  current = theme;
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // Storage is blocked: the choice lasts until the page is reloaded.
  }
  for (const listener of listeners) listener();
}

/** The dashboard's light or dark mode, remembered on this device. */
export function useTheme(): Theme {
  return React.useSyncExternalStore(subscribe, () => current);
}

/** True for dashboard addresses. Sign-in, setup, the time clock and the website keep their own look. */
export function isDashboardPath(pathname: string): boolean {
  return /^\/admin(?!\/(login|setup)(\/|$))(\/|$)/.test(pathname);
}

/** Puts the dashboard's theme on <html> while a dashboard address is open. The colours are in index.css. */
export function useApplyTheme() {
  const theme = useTheme();
  const inDashboard = isDashboardPath(useLocation().pathname);
  React.useLayoutEffect(() => {
    const { dataset } = document.documentElement;
    if (inDashboard) {
      dataset.app = "admin";
      dataset.theme = theme;
    } else {
      delete dataset.app;
      delete dataset.theme;
    }
  }, [inDashboard, theme]);
}
