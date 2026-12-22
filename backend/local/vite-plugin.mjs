/**
 * Serves the backend at /api while developing (npm run dev) and when
 * previewing a build locally (npm run preview), using .data/ in the project
 * folder instead of Google Sheets. Production sites talk to the Apps Script
 * web app set in VITE_API_URL instead.
 */
import path from "node:path";
import { createBackend } from "./runtime.mjs";

const MAX_BODY_BYTES = 20 * 1024 * 1024;

function middleware(getBackend) {
  return (req, res, next) => {
    const url = req.url ?? "";
    if (!url.startsWith("/api")) return next();

    const fileMatch = /^\/api\/files\/([^/?#]+)/.exec(url);
    if (fileMatch && req.method === "GET") {
      const file = getBackend().publicFile(decodeURIComponent(fileMatch[1]));
      if (!file) {
        res.statusCode = 404;
        return res.end("Not found");
      }
      res.setHeader("Content-Type", file.contentType);
      res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
      return res.end(file.bytes);
    }

    if (url !== "/api" && !url.startsWith("/api?")) return next();
    if (req.method !== "POST") {
      res.setHeader("Content-Type", "application/json");
      return res.end(JSON.stringify({ ok: true, data: { service: "Bayfront Oasis API (local)" }, count: null }));
    }
    const chunks = [];
    let size = 0;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) req.destroy();
      else chunks.push(chunk);
    });
    req.on("end", () => {
      let answer;
      try {
        answer = getBackend().handle(JSON.parse(Buffer.concat(chunks).toString("utf8")));
      } catch (e) {
        answer = { ok: false, data: null, count: null, error: { code: "22023", message: "The request could not be read.", details: String(e) } };
      }
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify(answer));
    });
  };
}

export function localBackend(options = {}) {
  let backend = null;
  let dataDir = null;
  const getBackend = () => (backend ??= createBackend({ dataDir }));
  return {
    name: "bayfront-local-backend",
    configResolved(config) {
      dataDir = options.dataDir ?? path.join(config.root, ".data");
    },
    configureServer(server) {
      server.middlewares.use(middleware(getBackend));
    },
    configurePreviewServer(server) {
      server.middlewares.use(middleware(getBackend));
    },
  };
}
