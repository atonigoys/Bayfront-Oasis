/**
 * Bayfront Oasis · Neon Function "bayfront" · stored files
 *
 * Neon Object Storage keys can read and write every file on the branch, so
 * they never reach a browser. This function holds them and lets the website
 * store and fetch files:
 *
 *   POST /files/upload?bucket=&path=&upsert=   body: the file bytes
 *   POST /files/remove                         body: { bucket, paths?, urls? }
 *   GET  /files/download?bucket=&path=
 *
 *   media     website and menu images; readable by anyone at their public
 *             address; staff may upload and delete
 *   receipts  expense documents; private; administrators only
 *
 * Who may do what is decided by the database: the caller's own Neon Auth token
 * is forwarded to the Data API's my_access() function, which validates the
 * token and answers with private.is_staff() / private.is_admin(). The function
 * itself holds no database password.
 *
 * Neon injects NEON_DATA_API_URL and the object storage AWS_* variables.
 * Build: npm run function:build
 */
import { AwsClient } from "aws4fetch";

const env = process.env;
const dataApi = (env.NEON_DATA_API_URL ?? "").replace(/\/+$/, "");
const s3Endpoint = (env.AWS_ENDPOINT_URL_S3 ?? "").replace(/\/+$/, "");
const s3 = new AwsClient({
  accessKeyId: env.AWS_ACCESS_KEY_ID ?? "",
  secretAccessKey: env.AWS_SECRET_ACCESS_KEY ?? "",
  region: env.AWS_REGION ?? "auto",
  service: "s3",
});

const CORS = {
  // Callers authenticate with a bearer token, never cookies, so any site may call.
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type",
  "Access-Control-Max-Age": "86400",
};

class Failure extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

function fail(status: number, code: string, message: string): never {
  throw new Failure(status, code, message);
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });
}

// ---------------------------------------------------------------------------
// Who is calling (answered by the database through the Data API)
// ---------------------------------------------------------------------------
interface Access {
  isStaff: boolean;
  isAdmin: boolean;
}

const ENDED = "Your session has ended. Please sign in again.";

async function access(request: Request): Promise<Access> {
  const header = request.headers.get("Authorization") ?? "";
  if (!/^Bearer \S+$/.test(header)) fail(401, "PGRST301", ENDED);
  const res = await fetch(`${dataApi}/rpc/my_access`, {
    method: "POST",
    headers: { Authorization: header, "Content-Type": "application/json" },
    body: "{}",
  });
  if (res.status === 401 || res.status === 403) fail(401, "PGRST301", ENDED);
  if (!res.ok) fail(502, "unknown", "Your access could not be checked. Please try again.");
  const a = (await res.json()) as { is_staff?: boolean; is_admin?: boolean };
  return { isStaff: a.is_staff === true, isAdmin: a.is_admin === true };
}

// ---------------------------------------------------------------------------
// Buckets
// ---------------------------------------------------------------------------
const BUCKETS: Record<string, { maxBytes: number; types: string[]; access: "staff" | "admin"; isPublic: boolean }> = {
  media: { maxBytes: 8 * 1024 * 1024, types: ["image/jpeg", "image/png", "image/webp", "image/avif"], access: "staff", isPublic: true },
  receipts: { maxBytes: 10 * 1024 * 1024, types: ["image/jpeg", "image/png", "image/webp", "application/pdf"], access: "admin", isPublic: false },
};

function bucketFor(a: Access, name: string | null) {
  const b = name ? BUCKETS[name] : undefined;
  if (!b || !name) fail(400, "22023", `Unknown storage bucket "${name ?? ""}".`);
  const allowed = b.access === "admin" ? a.isAdmin : a.isStaff;
  if (!allowed) fail(403, "42501", b.access === "admin" ? "Only an administrator can manage these documents." : "Only staff can manage these files.");
  return { name, ...b };
}

function checkPath(value: unknown): string {
  const p = String(value ?? "");
  if (!p || p.length > 300 || /(^|\/)\.\.?(\/|$)/.test(p) || p.startsWith("/") || /[\\:*?"<>|%#]/.test(p)) {
    fail(400, "22023", "That file name is not allowed.");
  }
  return p;
}

const objectUrl = (bucket: string, path: string) => `${s3Endpoint}/${bucket}/${path.split("/").map(encodeURIComponent).join("/")}`;

// ---------------------------------------------------------------------------
// Routes
// ---------------------------------------------------------------------------
async function upload(request: Request, url: URL): Promise<Response> {
  const b = bucketFor(await access(request), url.searchParams.get("bucket"));
  const path = checkPath(url.searchParams.get("path"));
  const type = (request.headers.get("Content-Type") ?? "").split(";")[0].trim().toLowerCase();
  if (!b.types.includes(type)) fail(415, "415", "This kind of file is not accepted here.");
  const bytes = new Uint8Array(await request.arrayBuffer());
  if (!bytes.length) fail(400, "22023", "The file is empty.");
  if (bytes.length > b.maxBytes) fail(413, "413", `The file is larger than ${Math.round(b.maxBytes / 1048576)} MB.`);

  const target = objectUrl(b.name, path);
  if (url.searchParams.get("upsert") !== "true") {
    const head = await s3.fetch(target, { method: "HEAD" });
    if (head.ok) fail(409, "23505", "A file with this name already exists.");
  }
  const put = await s3.fetch(target, { method: "PUT", body: bytes, headers: { "Content-Type": type } });
  if (!put.ok) {
    console.error("upload failed", put.status, await put.text().catch(() => ""));
    fail(502, "storage_error", "The file could not be stored. Please try again.");
  }
  return json({ path, fullPath: `${b.name}/${path}`, url: b.isPublic ? target : null });
}

async function remove(request: Request): Promise<Response> {
  const a = await access(request);
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    fail(400, "22023", "The request could not be read.");
  }
  const b = bucketFor(a, typeof body.bucket === "string" ? body.bucket : null);
  const prefix = `${s3Endpoint}/${b.name}/`;
  const paths = (Array.isArray(body.paths) ? body.paths : []).map(checkPath);
  // Website images are known by the public address upload returned.
  for (const u of Array.isArray(body.urls) ? body.urls : []) {
    const s = String(u);
    if (s.startsWith(prefix)) paths.push(checkPath(s.slice(prefix.length).split("/").map(decodeURIComponent).join("/")));
  }
  const removed: { name: string }[] = [];
  for (const path of paths) {
    const res = await s3.fetch(objectUrl(b.name, path), { method: "DELETE" });
    if (res.ok || res.status === 404) removed.push({ name: path });
  }
  return json(removed);
}

async function download(request: Request, url: URL): Promise<Response> {
  const b = bucketFor(await access(request), url.searchParams.get("bucket"));
  const path = checkPath(url.searchParams.get("path"));
  const res = await s3.fetch(objectUrl(b.name, path));
  if (res.status === 404) fail(404, "404", "The file was not found.");
  if (!res.ok) fail(502, "storage_error", "The file could not be fetched. Please try again.");
  return new Response(res.body, {
    headers: { ...CORS, "Content-Type": res.headers.get("Content-Type") ?? "application/octet-stream", "Cache-Control": "private, no-store" },
  });
}

async function route(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const key = `${request.method} ${url.pathname.replace(/\/+$/, "") || "/"}`;
  if (key === "GET /") return json({ ok: true, service: "bayfront" });
  if (key === "POST /files/upload") return upload(request, url);
  if (key === "POST /files/remove") return remove(request);
  if (key === "GET /files/download") return download(request, url);
  return fail(404, "404", "Not found.");
}

const handler = {
  async fetch(request: Request): Promise<Response> {
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
    try {
      return await route(request);
    } catch (e) {
      if (e instanceof Failure) return json({ code: e.code, message: e.message, details: null }, e.status);
      console.error(e);
      return json({ code: "unknown", message: "Something went wrong. Please try again.", details: null }, 500);
    }
  },
};

export default handler;
