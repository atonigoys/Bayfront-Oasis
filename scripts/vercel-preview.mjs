// Serves a built site the way vercel.json describes, for checking on this computer:
//   node scripts/vercel-preview.mjs [folder] [port]        (default: dist, 4173)
//
// It follows the same order as Vercel: a file that exists is served first, then the
// "rewrites" in vercel.json, and anything else gets 404.html with a 404 status. The
// "headers" rules are applied too. It is a stand-in written from Vercel's documented
// behaviour, not Vercel itself, so a preview deployment remains the final check.
import { createReadStream, existsSync, readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createBrotliCompress, createGzip } from "node:zlib";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const folder = resolve(process.argv[2] ?? join(root, "dist"));
const port = Number(process.argv[3] ?? 4173);
const config = JSON.parse(readFileSync(process.env.VERCEL_JSON ?? join(root, "vercel.json"), "utf8"));

const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
};
const compressible = new Set([".html", ".js", ".mjs", ".css", ".json", ".xml", ".txt", ".svg"]);

/** A vercel.json "source" as a pattern for the whole path. Only the plain-regex form used in this project is supported. */
const pattern = (source) => new RegExp(`^${source}$`);
const rewrites = (config.rewrites ?? []).map((rule) => ({ test: pattern(rule.source), destination: rule.destination }));
const headerRules = (config.headers ?? []).map((rule) => ({ test: pattern(rule.source), headers: rule.headers }));

/** The file that answers a path: the file itself, or index.html inside a folder of that name. */
function fileFor(path) {
  const clean = normalize(decodeURIComponent(path)).replace(/^([/\\])+/, "");
  const target = join(folder, clean);
  if (!target.startsWith(folder)) return null;
  if (existsSync(target) && statSync(target).isFile()) return target;
  const index = join(target, "index.html");
  if (existsSync(index) && statSync(index).isFile()) return index;
  return null;
}

createServer((request, response) => {
  const path = new URL(request.url ?? "/", "http://localhost").pathname;
  let status = 200;
  let file = fileFor(path);
  if (!file) {
    const rule = rewrites.find((item) => item.test.test(path));
    if (rule) file = fileFor(rule.destination);
  }
  if (!file) {
    status = 404;
    file = fileFor("/404.html");
  }

  const headers = { "Cache-Control": "public, max-age=0, must-revalidate" };
  for (const rule of headerRules) {
    if (rule.test.test(path)) for (const header of rule.headers) headers[header.key] = header.value;
  }
  if (!file) {
    response.writeHead(404, { ...headers, "Content-Type": "text/plain; charset=utf-8" });
    response.end("The page could not be found\n\nNOT_FOUND\n");
    return;
  }

  const extension = extname(file).toLowerCase();
  headers["Content-Type"] = types[extension] ?? "application/octet-stream";
  const accepts = String(request.headers["accept-encoding"] ?? "");
  const encoder = !compressible.has(extension)
    ? null
    : /\bbr\b/.test(accepts)
      ? ["br", createBrotliCompress()]
      : /\bgzip\b/.test(accepts)
        ? ["gzip", createGzip()]
        : null;
  if (encoder) headers["Content-Encoding"] = encoder[0];
  else headers["Content-Length"] = statSync(file).size;
  response.writeHead(status, headers);
  if (request.method === "HEAD") return void response.end();
  const stream = createReadStream(file);
  if (encoder) stream.pipe(encoder[1]).pipe(response);
  else stream.pipe(response);
}).listen(port, () => {
  console.log(`Serving ${folder} with the rules in vercel.json at http://localhost:${port}`);
});
