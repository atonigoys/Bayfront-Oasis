import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

/** "3 guests", "1 guest". */
export function plural(count: number, singular: string, pluralForm = `${singular}s`): string {
  return `${count.toLocaleString("en-PH")} ${count === 1 ? singular : pluralForm}`;
}

/** Trims a string and turns an empty result into null, for optional database columns. */
export function blankToNull(value: string | null | undefined): string | null {
  const trimmed = (value ?? "").trim();
  return trimmed === "" ? null : trimmed;
}

/** Initials for an avatar: "Maria Santos" becomes "MS". */
export function initials(name: string | null | undefined): string {
  const parts = (name ?? "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

/** Escapes the characters that have meaning inside a PostgREST `ilike` / `or` filter. */
export function escapeFilter(term: string): string {
  return term.replace(/[%_\\]/g, (c) => `\\${c}`).replace(/[,()"]/g, " ").trim();
}

export function slugify(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function isNonEmpty<T>(value: T | null | undefined): value is T {
  return value !== null && value !== undefined;
}

/** Makes sure there are `height` px below a field for its popup, scrolling only by what is missing. */
export function makeRoomBelow(field: HTMLElement | null, height: number): void {
  if (!field || window.innerHeight - field.getBoundingClientRect().bottom >= height) return;
  field.style.scrollMarginBottom = `${height}px`;
  field.scrollIntoView({ block: "nearest", behavior: "instant" });
  field.style.scrollMarginBottom = "";
}
