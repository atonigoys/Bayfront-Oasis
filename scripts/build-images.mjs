// Makes the smaller copies of the site's bundled pictures, so a phone does not download a
// desktop-sized file.
//
//   node scripts/build-images.mjs          (also: run images; it runs before every build)
//
// For every picture in public/images/venue, public/images/stock and public/images/brand it
// writes WebP copies at several widths into public/images/r/, and records them in
// src/lib/image-manifest.json, which the website reads to build `srcset`.
//
// Each copy carries a fingerprint of its original in its name (name-640.1a2b3c4d.webp). When
// a picture is replaced, its copies get new names, which is what lets vercel.json tell
// browsers to keep /images/r/ for a year. Pictures that have not changed are left alone.
//
// To replace a picture: save the new file over the old one with the same name, run this
// script, and commit the changes.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { basename, extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const root = fileURLToPath(new URL("..", import.meta.url));
const publicDir = join(root, "public");
const outDir = join(publicDir, "images", "r");
const manifestPath = join(root, "src", "lib", "image-manifest.json");

/** Change this to make every copy again, for example after changing the settings below. */
const RECIPE = "1";

const photoWidths = [320, 640, 960, 1440];
/** Upright crops from the middle of a wide photograph, for a full-screen picture on a phone. */
const tallWidths = [400, 640];
const TALL_RATIO = 2 / 3;

const groups = [
  { folder: "images/venue", widths: photoWidths, tall: true, quality: 72 },
  { folder: "images/stock", widths: photoWidths, tall: true, quality: 72 },
  // The logo and lettering have clear backgrounds and sharp edges, so they are kept at a higher quality.
  { folder: "images/brand", widths: [96, 192, 288, 480, 960, 1400], tall: false, quality: 90 },
];

const previous = existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, "utf8")) : {};
const manifest = {};
const wanted = new Set();
let made = 0;

mkdirSync(outDir, { recursive: true });

for (const group of groups) {
  const folder = join(publicDir, group.folder);
  const files = readdirSync(folder)
    .filter((name) => /\.(jpe?g|png|webp)$/i.test(name))
    .sort();
  for (const name of files) {
    const source = join(folder, name);
    const bytes = readFileSync(source);
    const hash = createHash("sha256").update(RECIPE).update(bytes).digest("hex").slice(0, 8);
    const key = `/${group.folder}/${name}`;
    const stem = basename(name, extname(name));
    const { width, height } = await sharp(bytes).metadata();

    // Never larger than the original: a picture is only ever made smaller.
    const widths = group.widths.filter((w) => w <= width);
    if (widths.length === 0) widths.push(width);

    const tallFull = Math.round(height * TALL_RATIO);
    const tall =
      group.tall && width / height > 1.2 && width >= 1000
        ? [...tallWidths.filter((w) => w < tallFull), tallFull].map((w) => [w, Math.round(w / TALL_RATIO)])
        : [];

    const entry = { w: width, h: height, hash, widths, ...(tall.length ? { tall } : {}) };
    manifest[key] = entry;

    const outputs = [
      ...widths.map((w) => ({ file: `${stem}-${w}.${hash}.webp`, make: (image) => image.resize({ width: w }) })),
      ...tall.map(([w, h]) => ({
        file: `${stem}-t${w}.${hash}.webp`,
        make: (image) => image.resize({ width: w, height: h, fit: "cover", position: "centre" }),
      })),
    ];
    for (const output of outputs) {
      wanted.add(output.file);
      const target = join(outDir, output.file);
      const unchanged = JSON.stringify(previous[key]) === JSON.stringify(entry) && existsSync(target);
      if (unchanged) continue;
      await output
        .make(sharp(bytes))
        .webp({ quality: group.quality, alphaQuality: 100, effort: 6, smartSubsample: true })
        .toFile(target);
      made += 1;
    }
  }
}

// Copies of pictures that were replaced or removed are no longer needed.
let removed = 0;
for (const name of readdirSync(outDir)) {
  if (!wanted.has(name)) {
    rmSync(join(outDir, name));
    removed += 1;
  }
}

const text = `${JSON.stringify(manifest, null, 2)}\n`;
if (!existsSync(manifestPath) || readFileSync(manifestPath, "utf8") !== text) writeFileSync(manifestPath, text);

console.log(
  `Pictures: ${Object.keys(manifest).length} originals, ${wanted.size} smaller copies (${made} made now, ${removed} removed).`,
);
