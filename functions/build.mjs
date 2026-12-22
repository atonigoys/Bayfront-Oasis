// Bundles functions/bayfront.ts into functions/dist/index.mjs and zips it as
// functions/dist/bayfront.zip, the archive Neon's deploy endpoint expects.
//   npm run function:build
import { build } from "esbuild";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { deflateRawSync } from "node:zlib";

const here = dirname(fileURLToPath(import.meta.url));
const dist = join(here, "dist");
mkdirSync(dist, { recursive: true });

await build({
  entryPoints: [join(here, "bayfront.ts")],
  outfile: join(dist, "index.mjs"),
  bundle: true,
  platform: "node",
  target: "node24",
  format: "esm",
  minify: true,
  legalComments: "none",
  external: ["pg-native"],
  // Restores require/__filename/__dirname for bundled CommonJS packages such as pg.
  banner: {
    js: "import{createRequire as ___cr}from'module';import{fileURLToPath as ___f}from'url';import{dirname as ___d}from'path';const require=___cr(import.meta.url);const __filename=___f(import.meta.url);const __dirname=___d(__filename);",
  },
  logLevel: "warning",
});

// A minimal single-file ZIP (deflate), so no zip tool is needed.
const data = readFileSync(join(dist, "index.mjs"));
const name = Buffer.from("index.mjs");
const compressed = deflateRawSync(data);
const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
let crc = 0xffffffff;
for (const byte of data) crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8);
crc = (crc ^ 0xffffffff) >>> 0;

const local = Buffer.alloc(30);
local.writeUInt32LE(0x04034b50, 0);
local.writeUInt16LE(20, 4);
local.writeUInt16LE(0, 6);
local.writeUInt16LE(8, 8);
local.writeUInt32LE(0, 10);
local.writeUInt32LE(crc, 14);
local.writeUInt32LE(compressed.length, 18);
local.writeUInt32LE(data.length, 22);
local.writeUInt16LE(name.length, 26);
local.writeUInt16LE(0, 28);

const central = Buffer.alloc(46);
central.writeUInt32LE(0x02014b50, 0);
central.writeUInt16LE(20, 4);
central.writeUInt16LE(20, 6);
central.writeUInt16LE(0, 8);
central.writeUInt16LE(8, 10);
central.writeUInt32LE(0, 12);
central.writeUInt32LE(crc, 16);
central.writeUInt32LE(compressed.length, 20);
central.writeUInt32LE(data.length, 24);
central.writeUInt16LE(name.length, 28);
central.writeUInt32LE(0, 30);
central.writeUInt32LE(0, 34);
central.writeUInt32LE((0o100644 * 0x10000) >>> 0, 38);
central.writeUInt32LE(0, 42);

const centralOffset = local.length + name.length + compressed.length;
const end = Buffer.alloc(22);
end.writeUInt32LE(0x06054b50, 0);
end.writeUInt16LE(1, 8);
end.writeUInt16LE(1, 10);
end.writeUInt32LE(central.length + name.length, 12);
end.writeUInt32LE(centralOffset, 16);

const zip = Buffer.concat([local, name, compressed, central, name, end]);
writeFileSync(join(dist, "bayfront.zip"), zip);
console.log(`functions/dist/index.mjs ${Math.round(data.length / 1024)} KB, bayfront.zip ${Math.round(zip.length / 1024)} KB`);
