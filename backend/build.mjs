// Bundles backend/src/*.js into backend/dist/Code.gs, the single file to paste
// into the Apps Script editor, and copies appsscript.json beside it.
// Run with: npm run backend:build
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { sourceFiles } from "./local/runtime.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const dist = path.join(here, "dist");

const parts = sourceFiles().map((file) => {
  const name = path.basename(file);
  return `// ===== ${name} ${"=".repeat(Math.max(0, 70 - name.length))}\n\n${fs.readFileSync(file, "utf8").trim()}\n`;
});

const banner = `/**
 * Bayfront Oasis · backend for Google Apps Script
 *
 * Generated from backend/src by \`npm run backend:build\`. Do not edit here:
 * change the files in backend/src and build again, so the version tested on
 * the computer and the version running in Google stay the same.
 *
 * Setup: see backend/README.md.
 */

`;
const code = banner + parts.join("\n");

// Fail the build on syntax Apps Script would reject.
new vm.Script(code, { filename: "Code.gs" });
for (const [pattern, what] of [
  [/\?\.|\?\?/, "optional chaining or ??"],
  [/^\s*(import|export)\s/m, "import/export"],
  [/\breplaceAll\(/, "replaceAll"],
]) {
  if (pattern.test(code)) throw new Error(`Code.gs uses ${what}, which this backend avoids for Apps Script.`);
}

fs.mkdirSync(dist, { recursive: true });
fs.writeFileSync(path.join(dist, "Code.gs"), code);
fs.copyFileSync(path.join(here, "appsscript.json"), path.join(dist, "appsscript.json"));
console.log(`Wrote ${path.relative(process.cwd(), path.join(dist, "Code.gs"))} (${(code.length / 1024).toFixed(0)} KB, ${parts.length} parts).`);
