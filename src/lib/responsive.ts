// Written in full (file extension, "with") because the build loads this file directly too.
import manifest from "./image-manifest.json" with { type: "json" };

/**
 * Smaller copies of the pictures bundled with the site (public/images), so a phone does not
 * download a desktop-sized file. The copies and the list of them (image-manifest.json) are
 * made by scripts/build-images.mjs. A picture that is not in the list, such as one uploaded
 * from the dashboard, is used as it is.
 */

interface Entry {
  /** The original's size in pixels. */
  w: number;
  h: number;
  /** A fingerprint of the original, part of each copy's file name. */
  hash: string;
  widths: number[];
  /** Upright crops from the middle of a wide photograph, as [width, height]. */
  tall?: number[][];
}

const entries = manifest as Record<string, Entry>;

function copyUrl(src: string, label: string, hash: string): string {
  const stem = src.slice(src.lastIndexOf("/") + 1).replace(/\.[^.]+$/, "");
  return `/images/r/${stem}-${label}.${hash}.webp`;
}

export interface ResponsiveImage {
  src: string;
  srcSet?: string;
  sizes?: string;
  width?: number;
  height?: number;
}

/**
 * What an <img> needs to let the browser pick a copy of the right size. `sizes` says how wide
 * the picture is shown, in CSS terms (for example "(min-width: 1024px) 50vw, 100vw").
 */
export function responsiveImage(src: string, sizes: string): ResponsiveImage {
  const entry = entries[src];
  if (!entry) return { src };
  const candidates = entry.widths.map((width) => `${copyUrl(src, String(width), entry.hash)} ${width}w`);
  // The original stays on offer for screens that can show more than the largest copy.
  const largest = entry.widths[entry.widths.length - 1] ?? 0;
  if (entry.w > largest) candidates.push(`${src} ${entry.w}w`);
  // Browsers that ignore srcset get a middle size.
  const fallback = [...entry.widths].reverse().find((width) => width <= 960) ?? entry.widths[0];
  return {
    src: fallback ? copyUrl(src, String(fallback), entry.hash) : src,
    srcSet: candidates.join(", "),
    sizes,
    width: entry.w,
    height: entry.h,
  };
}

/** The upright crops of a wide photograph, for a <source> aimed at phones held upright. Null when there are none. */
export function tallImage(src: string): { srcSet: string; width: number; height: number } | null {
  const entry = entries[src];
  if (!entry?.tall?.length) return null;
  const [width, height] = entry.tall[entry.tall.length - 1];
  return {
    srcSet: entry.tall.map(([w]) => `${copyUrl(src, `t${w}`, entry.hash)} ${w}w`).join(", "),
    width,
    height,
  };
}

/** The original size of a bundled picture, when it is known. */
export function imageSize(src: string): { width: number; height: number } | null {
  const entry = entries[src];
  return entry ? { width: entry.w, height: entry.h } : null;
}
