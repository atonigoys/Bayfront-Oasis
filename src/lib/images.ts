import { db, MEDIA_BUCKET } from "./db";

export const ACCEPTED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/avif"];
export const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;

export interface PreparedImage {
  blob: Blob;
  extension: string;
  width: number;
  height: number;
}

/**
 * Scales a photograph down to at most `maxDimension` pixels on its longest
 * side and re-encodes it as WebP, so a 10 MB phone photo does not become a
 * 10 MB page load. Every upload is stored as WebP, transparent logos included.
 */
export async function prepareImage(file: File, maxDimension = 2400, quality = 0.84): Promise<PreparedImage> {
  if (!ACCEPTED_IMAGE_TYPES.includes(file.type)) {
    throw new Error("Choose a JPEG, PNG, WebP or AVIF image.");
  }

  const bitmap = await createImageBitmap(file).catch(() => {
    throw new Error("That file could not be read as an image.");
  });

  const scale = Math.min(1, maxDimension / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) {
    bitmap.close();
    throw new Error("This browser could not process the image.");
  }
  context.imageSmoothingQuality = "high";
  context.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/webp", quality));
  if (!blob) throw new Error("This browser could not process the image.");
  // A browser that cannot write WebP hands back a PNG instead. Nothing but WebP is stored.
  if (blob.type !== "image/webp") {
    throw new Error("This browser cannot convert images to WebP. Please upload from Chrome or Edge.");
  }
  if (blob.size > MAX_UPLOAD_BYTES) throw new Error("The image is too large, even after resizing. Try a smaller file.");
  return { blob, extension: "webp", width, height };
}

export interface UploadedImage {
  url: string;
  path: string;
  width: number;
  height: number;
}

/** Resizes and uploads an image to the public media bucket under `folder/`, returning its public URL. */
export async function uploadImage(file: File, folder: string, maxDimension = 2400): Promise<UploadedImage> {
  const prepared = await prepareImage(file, maxDimension);
  const path = `${folder.replace(/^\/+|\/+$/g, "")}/${crypto.randomUUID()}.${prepared.extension}`;
  const { data, error } = await db.storage.from(MEDIA_BUCKET).upload(path, prepared.blob, {
    contentType: prepared.blob.type || `image/${prepared.extension}`,
    upsert: false,
  });
  if (error) throw error;
  if (!data?.url) throw new Error("The image was saved but no public address came back. Please try again.");
  return { url: data.url, path, width: prepared.width, height: prepared.height };
}

/**
 * Removes an uploaded image when it is replaced. Only files this site stored
 * are removed; bundled placeholders and outside addresses are left alone.
 */
export async function removeUploadedImage(url: string | null | undefined): Promise<void> {
  if (!url || url.startsWith("/images/")) return;
  await db.storage.from(MEDIA_BUCKET).removeByUrl([url]);
}
