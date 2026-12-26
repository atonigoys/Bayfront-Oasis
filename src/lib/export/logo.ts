import { BRAND } from "@/lib/constants";

export interface ExportLogo {
  /** PNG on a white background, so it looks the same in every PDF and spreadsheet reader. */
  dataUrl: string;
  blob: Blob;
  width: number;
  height: number;
}

const MAX_SIDE = 600;
const LOAD_TIMEOUT = 8000;

async function draw(src: string): Promise<ExportLogo> {
  const image = new Image();
  image.crossOrigin = "anonymous";
  await new Promise<void>((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error("The logo took too long to load.")), LOAD_TIMEOUT);
    image.onload = () => {
      window.clearTimeout(timer);
      resolve();
    };
    image.onerror = () => {
      window.clearTimeout(timer);
      reject(new Error("The logo could not be loaded."));
    };
    image.src = src;
  });
  if (!image.naturalWidth || !image.naturalHeight) throw new Error("The logo has no size.");

  const scale = Math.min(1, MAX_SIDE / Math.max(image.naturalWidth, image.naturalHeight));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("The logo could not be drawn.");
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("The logo could not be drawn.");
  return { dataUrl: canvas.toDataURL("image/png"), blob, width: canvas.width, height: canvas.height };
}

/** The uploaded logo, else the built-in one, else none: a missing logo must never stop a report. */
export async function loadExportLogo(uploaded: string | null | undefined): Promise<ExportLogo | null> {
  for (const src of [uploaded, BRAND.logo]) {
    if (!src) continue;
    try {
      return await draw(src);
    } catch (error) {
      console.warn("A logo could not be added to the report.", error);
    }
  }
  return null;
}

/** The largest size that fits the box while keeping the logo's proportions. */
export function fitLogo(logo: { width: number; height: number }, maxWidth: number, maxHeight: number) {
  const scale = Math.min(maxWidth / logo.width, maxHeight / logo.height);
  return { width: logo.width * scale, height: logo.height * scale };
}
