import { env, isBackendConfigured } from "./env";

/**
 * The website's connection to the Bayfront Oasis backend: a Google Apps Script
 * web app attached to the business's Google Sheet (backend/), or the same code
 * running locally at /api during development.
 *
 * The interface mirrors the small part of the Supabase client the modules use:
 *   db.from("sales").select("*, customer:customers(full_name)").eq("id", id).maybeSingle()
 *   db.rpc("record_payment", { p_sale_id, ... })
 *   db.auth.signInWithPassword({ email, password })
 *   db.storage.from("receipts").upload(path, file)
 *   db.functions.invoke("staff-admin", { body })
 * Each call resolves to { data, error, count } and never throws; `error` is a
 * DbError with the server's message, ready to show to the person using the page.
 * Every permission check happens on the server.
 */

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------
export class DbError extends Error {
  code: string;
  details: string | null;
  hint: string | null = null;
  constructor(code: string, message: string, details: string | null = null) {
    super(message);
    this.name = "DbError";
    this.code = code;
    this.details = details;
  }
}

export interface DbResult<T = any> {
  data: T;
  error: DbError | null;
  count: number | null;
  status: number;
  statusText: string;
}

interface Wire {
  ok: boolean;
  data: unknown;
  count: number | null;
  error?: { code: string; message: string; details: string | null };
}

// ---------------------------------------------------------------------------
// Session storage
// ---------------------------------------------------------------------------
export interface DbUser {
  id: string;
  email: string;
}

export interface Session {
  access_token: string;
  token_type: string;
  expires_at: number | null;
  user: DbUser;
}

type AuthEvent = "INITIAL_SESSION" | "SIGNED_IN" | "SIGNED_OUT" | "USER_UPDATED";
type AuthListener = (event: AuthEvent, session: Session | null) => void;

const SESSION_KEY = "bayfront-oasis-session";
const listeners = new Set<AuthListener>();

function readStoredSession(): Session | null {
  try {
    const raw = globalThis.localStorage?.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Session;
    if (!parsed?.access_token || !parsed.user?.id) return null;
    if (parsed.expires_at && parsed.expires_at * 1000 <= Date.now()) return null;
    return parsed;
  } catch {
    return null;
  }
}

let currentSession: Session | null = readStoredSession();

function setSession(next: Session | null, event: AuthEvent) {
  currentSession = next;
  try {
    if (next) globalThis.localStorage?.setItem(SESSION_KEY, JSON.stringify(next));
    else globalThis.localStorage?.removeItem(SESSION_KEY);
  } catch {
    // Private browsing: the session lasts for this page only.
  }
  for (const listener of listeners) listener(event, next);
}

// Signing in or out in another tab applies here too.
if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => {
    if (e.key !== SESSION_KEY) return;
    const next = readStoredSession();
    currentSession = next;
    for (const listener of listeners) listener(next ? "SIGNED_IN" : "SIGNED_OUT", next);
  });
}

// ---------------------------------------------------------------------------
// Transport
// ---------------------------------------------------------------------------
const NOT_CONFIGURED = new DbError(
  "not_configured",
  "The website is not connected to its data yet. Set VITE_API_URL to the Apps Script web app address (see the README).",
);

async function post(payload: Record<string, unknown>, signal?: AbortSignal): Promise<Wire> {
  let response: Response;
  try {
    response = await fetch(env.apiUrl, {
      method: "POST",
      // text/plain keeps this a "simple" request, which Apps Script accepts from any site.
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(payload),
      redirect: "follow",
      signal,
    });
  } catch (e) {
    if ((e as Error)?.name === "AbortError") throw e;
    return { ok: false, data: null, count: null, error: { code: "network", message: "Could not reach the server. Check your connection and try again.", details: null } };
  }
  if (!response.ok) {
    return {
      ok: false,
      data: null,
      count: null,
      error: { code: String(response.status), message: `The server answered with an error (${response.status}). Please try again.`, details: null },
    };
  }
  try {
    return (await response.json()) as Wire;
  } catch {
    return {
      ok: false,
      data: null,
      count: null,
      error: {
        code: "bad_response",
        message: "The server's answer could not be read. If this keeps happening, check that VITE_API_URL is the web app's /exec address.",
        details: null,
      },
    };
  }
}

/** Sends one request with the signed-in session, if any. */
async function call<T = any>(payload: Record<string, unknown>, signal?: AbortSignal): Promise<DbResult<T>> {
  if (!isBackendConfigured) return { data: null as T, error: NOT_CONFIGURED, count: null, status: 0, statusText: "" };
  const token = currentSession?.access_token ?? null;
  let wire = await post({ ...payload, token }, signal);
  if (!wire.ok && wire.error?.code === "PGRST301" && token) {
    // The session ended (expired, signed out elsewhere, or password changed).
    setSession(null, "SIGNED_OUT");
    if (payload.op !== "auth") wire = await post({ ...payload, token: null }, signal);
  }
  if (!wire.ok) {
    const e = wire.error ?? { code: "unknown", message: "Something went wrong. Please try again.", details: null };
    return { data: null as T, error: new DbError(e.code, e.message, e.details), count: null, status: 400, statusText: "Bad Request" };
  }
  return { data: wire.data as T, error: null, count: wire.count ?? null, status: 200, statusText: "OK" };
}

// ---------------------------------------------------------------------------
// Table queries
// ---------------------------------------------------------------------------
type Filter = { column: string; op: string; value: unknown; not?: boolean } | { or: string; referencedTable?: string };
type CountOption = { count?: "exact" | "planned" | "estimated"; head?: boolean };

export class QueryBuilder<T = any> implements PromiseLike<DbResult<T>> {
  private req: Record<string, unknown>;
  private filters: Filter[] = [];
  private orders: { column: string; ascending?: boolean; nullsFirst?: boolean }[] = [];
  private signal?: AbortSignal;

  constructor(table: string) {
    this.req = { op: "select", table, select: "*" };
  }

  select(columns = "*", options: CountOption = {}): QueryBuilder<any> {
    if (this.req.op === "select") {
      this.req.select = columns;
      if (options.count) this.req.count = options.count;
      if (options.head) this.req.head = true;
    } else {
      this.req.select = columns;
    }
    return this as QueryBuilder<any>;
  }

  insert(values: object | object[], options: { count?: "exact" } = {}): QueryBuilder<any> {
    this.req = { op: "insert", table: this.req.table, values, count: options.count };
    return this as QueryBuilder<any>;
  }

  update(values: object, options: { count?: "exact" } = {}): QueryBuilder<any> {
    this.req = { op: "update", table: this.req.table, values, count: options.count };
    return this as QueryBuilder<any>;
  }

  upsert(values: object | object[], options: { onConflict?: string; count?: "exact" } = {}): QueryBuilder<any> {
    this.req = { op: "upsert", table: this.req.table, values, onConflict: options.onConflict, count: options.count };
    return this as QueryBuilder<any>;
  }

  delete(options: { count?: "exact" } = {}): QueryBuilder<any> {
    this.req = { op: "delete", table: this.req.table, count: options.count };
    return this as QueryBuilder<any>;
  }

  private add(column: string, op: string, value: unknown) {
    this.filters.push({ column, op, value });
    return this;
  }

  eq(column: string, value: unknown) {
    return this.add(column, "eq", value);
  }
  neq(column: string, value: unknown) {
    return this.add(column, "neq", value);
  }
  gt(column: string, value: unknown) {
    return this.add(column, "gt", value);
  }
  gte(column: string, value: unknown) {
    return this.add(column, "gte", value);
  }
  lt(column: string, value: unknown) {
    return this.add(column, "lt", value);
  }
  lte(column: string, value: unknown) {
    return this.add(column, "lte", value);
  }
  like(column: string, pattern: string) {
    return this.add(column, "like", pattern);
  }
  ilike(column: string, pattern: string) {
    return this.add(column, "ilike", pattern);
  }
  is(column: string, value: null | boolean) {
    return this.add(column, "is", value);
  }
  in(column: string, values: readonly unknown[]) {
    return this.add(column, "in", [...values]);
  }
  contains(column: string, value: unknown) {
    return this.add(column, "cs", value);
  }
  not(column: string, op: string, value: unknown) {
    this.filters.push({ column, op, value, not: true });
    return this;
  }
  match(values: Record<string, unknown>) {
    for (const [column, value] of Object.entries(values)) this.add(column, "eq", value);
    return this;
  }
  filter(column: string, op: string, value: unknown) {
    return this.add(column, op, value);
  }
  or(expression: string, options: { referencedTable?: string; foreignTable?: string } = {}) {
    this.filters.push({ or: expression, referencedTable: options.referencedTable ?? options.foreignTable });
    return this;
  }

  order(column: string, options: { ascending?: boolean; nullsFirst?: boolean } = {}) {
    this.orders.push({ column, ascending: options.ascending, nullsFirst: options.nullsFirst });
    return this;
  }
  limit(count: number) {
    this.req.limit = count;
    return this;
  }
  range(from: number, to: number) {
    this.req.range = [from, to];
    return this;
  }
  single(): QueryBuilder<any> {
    this.req.single = "single";
    return this as QueryBuilder<any>;
  }
  maybeSingle(): QueryBuilder<any> {
    this.req.single = "maybe";
    return this as QueryBuilder<any>;
  }
  abortSignal(signal: AbortSignal) {
    this.signal = signal;
    return this;
  }
  returns<R>(): QueryBuilder<R> {
    return this as unknown as QueryBuilder<R>;
  }

  then<R1 = DbResult<T>, R2 = never>(
    onfulfilled?: ((value: DbResult<T>) => R1 | PromiseLike<R1>) | null,
    onrejected?: ((reason: unknown) => R2 | PromiseLike<R2>) | null,
  ): PromiseLike<R1 | R2> {
    const payload: Record<string, unknown> = { ...this.req, filters: this.filters, order: this.orders };
    return call<T>(payload, this.signal).then(onfulfilled, onrejected);
  }
}

// ---------------------------------------------------------------------------
// Server functions
// ---------------------------------------------------------------------------
class RpcCall<T = any> implements PromiseLike<DbResult<T>> {
  private mode: "single" | "maybe" | null = null;
  private signal?: AbortSignal;
  constructor(
    private name: string,
    private args: Record<string, unknown>,
  ) {}
  single(): RpcCall<any> {
    this.mode = "single";
    return this;
  }
  maybeSingle(): RpcCall<any> {
    this.mode = "maybe";
    return this;
  }
  abortSignal(signal: AbortSignal) {
    this.signal = signal;
    return this;
  }
  returns<R>(): RpcCall<R> {
    return this as unknown as RpcCall<R>;
  }
  then<R1 = DbResult<T>, R2 = never>(
    onfulfilled?: ((value: DbResult<T>) => R1 | PromiseLike<R1>) | null,
    onrejected?: ((reason: unknown) => R2 | PromiseLike<R2>) | null,
  ): PromiseLike<R1 | R2> {
    return call<T>({ op: "rpc", name: this.name, args: this.args }, this.signal)
      .then((result) => {
        if (result.error || !this.mode || !Array.isArray(result.data)) return result;
        const rows = result.data as unknown[];
        if (rows.length === 1 || (rows.length === 0 && this.mode === "maybe")) return { ...result, data: (rows[0] ?? null) as T };
        return { ...result, data: null as T, error: new DbError("PGRST116", "Expected exactly one row.") };
      })
      .then(onfulfilled, onrejected);
  }
}

// ---------------------------------------------------------------------------
// Files
// ---------------------------------------------------------------------------
function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result ?? "");
      resolve(result.slice(result.indexOf(",") + 1));
    };
    reader.onerror = () => reject(new DbError("file_read", "The file could not be read."));
    reader.readAsDataURL(blob);
  });
}

function base64ToBlob(base64: string, type: string): Blob {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type });
}

/** Where a stored public file is served from. Local files are relative to the dev server. */
function absoluteFileUrl(url: string | null): string | null {
  if (!url) return null;
  return url;
}

function bucket(name: string) {
  return {
    async upload(path: string, file: Blob, options: { contentType?: string; upsert?: boolean; cacheControl?: string } = {}) {
      let base64: string;
      try {
        base64 = await blobToBase64(file);
      } catch (e) {
        return { data: null, error: e as DbError };
      }
      const result = await call<{ path: string; fullPath: string; url: string | null }>({
        op: "storage",
        action: "upload",
        bucket: name,
        path,
        base64,
        contentType: options.contentType || file.type,
        upsert: Boolean(options.upsert),
      });
      if (result.error) return { data: null, error: result.error };
      return { data: { ...result.data, url: absoluteFileUrl(result.data.url) }, error: null };
    },
    async remove(paths: string[]) {
      const result = await call<{ name: string }[]>({ op: "storage", action: "remove", bucket: name, paths });
      return { data: result.data, error: result.error };
    },
    /** Removes stored files by the public address that upload returned. */
    async removeByUrl(urls: string[]) {
      const result = await call<{ name: string }[]>({ op: "storage", action: "remove", bucket: name, urls });
      return { data: result.data, error: result.error };
    },
    async download(path: string) {
      const result = await call<{ base64: string; contentType: string; name: string }>({ op: "storage", action: "download", bucket: name, path });
      if (result.error) return { data: null, error: result.error };
      return { data: base64ToBlob(result.data.base64, result.data.contentType), error: null };
    },
    /**
     * Private files are fetched through the server (which checks who is asking)
     * and handed to the page as a temporary in-browser address.
     */
    async createSignedUrl(path: string, _expiresIn: number) {
      const file = await this.download(path);
      if (file.error || !file.data) return { data: null, error: file.error };
      const signedUrl = URL.createObjectURL(file.data);
      setTimeout(() => URL.revokeObjectURL(signedUrl), 10 * 60 * 1000);
      return { data: { signedUrl }, error: null };
    },
  };
}

// ---------------------------------------------------------------------------
// The client
// ---------------------------------------------------------------------------
export const db = {
  from(table: string) {
    return new QueryBuilder(table);
  },

  rpc<T = any>(name: string, args: Record<string, unknown> = {}) {
    return new RpcCall<T>(name, args);
  },

  auth: {
    /** The stored session, confirmed with the server when there is one. */
    async getSession(): Promise<{ data: { session: Session | null }; error: DbError | null }> {
      const stored = readStoredSession();
      if (!stored || !isBackendConfigured) return { data: { session: null }, error: null };
      currentSession = stored;
      const result = await call<{ user: DbUser; expires_at: number | null } | null>({ op: "auth", action: "session" });
      if (result.error) {
        // Offline or the server is unreachable: keep the session and let pages report the problem.
        if (result.error.code === "network") return { data: { session: currentSession }, error: null };
        return { data: { session: null }, error: null };
      }
      if (!result.data) {
        setSession(null, "SIGNED_OUT");
        return { data: { session: null }, error: null };
      }
      const confirmed = { ...stored, user: result.data.user, expires_at: result.data.expires_at };
      currentSession = confirmed;
      return { data: { session: confirmed }, error: null };
    },

    async getUser(): Promise<{ data: { user: DbUser | null }; error: DbError | null }> {
      return { data: { user: currentSession?.user ?? null }, error: null };
    },

    onAuthStateChange(callback: AuthListener) {
      listeners.add(callback);
      return { data: { subscription: { unsubscribe: () => listeners.delete(callback) } } };
    },

    async signInWithPassword(credentials: { email: string; password: string }) {
      const result = await call<Session>({ op: "auth", action: "signIn", email: credentials.email, password: credentials.password });
      if (result.error) return { data: { session: null, user: null }, error: result.error };
      setSession(result.data, "SIGNED_IN");
      return { data: { session: result.data, user: result.data.user }, error: null };
    },

    async signOut() {
      if (currentSession) await call({ op: "auth", action: "signOut" });
      setSession(null, "SIGNED_OUT");
      return { error: null };
    },

    /** Changes the signed-in person's password. Other devices are signed out. */
    async updateUser(attributes: { password: string; currentPassword?: string }) {
      const result = await call({ op: "auth", action: "updatePassword", password: attributes.password, currentPassword: attributes.currentPassword });
      if (result.error) return { data: { user: null }, error: result.error };
      if (currentSession) setSession(currentSession, "USER_UPDATED");
      return { data: { user: currentSession?.user ?? null }, error: null };
    },

    /** Checks the signed-in person's current password without starting a new session. */
    async verifyPassword(password: string) {
      const result = await call<boolean>({ op: "auth", action: "verifyPassword", password });
      return { data: Boolean(result.data), error: result.error };
    },
  },

  storage: {
    from: bucket,
  },

  functions: {
    async invoke<T = any>(name: string, options: { body?: Record<string, unknown> } = {}) {
      const result = await call<T>({ op: "function", name, body: options.body ?? {} });
      return { data: result.data, error: result.error };
    },
  },
};

export const MEDIA_BUCKET = "media";
export const RECEIPTS_BUCKET = "receipts";
