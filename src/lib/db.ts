import { createClient } from "@neon/neon-js/supabase";
import { env, isBackendConfigured } from "./env";

/**
 * The website's connection to Neon:
 *   db.from("sales").select("*, customer:customers(full_name)").eq("id", id).maybeSingle()
 *   db.rpc("record_payment", { p_sale_id, ... })        Neon Data API (PostgREST)
 *   db.auth.signInWithPassword({ email, password })    Neon Auth (Managed Better Auth)
 *   db.storage.from("receipts").upload(path, file)     the "bayfront" Neon Function
 *
 * Queries resolve to { data, error, count } and never throw. Visitors who are
 * not signed in get a short-lived anonymous token, so the public website can
 * read published content and send reservation requests. Every permission
 * check happens in the database (grants and row level security).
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

export interface DbUser {
  id: string;
  email?: string;
}

export interface Session {
  access_token: string;
  token_type?: string;
  expires_at?: number | null;
  user: DbUser;
}

const NOT_CONFIGURED = new DbError(
  "not_configured",
  "The website is not connected to its data yet. Set VITE_NEON_URL to the Neon database URL (see the README).",
);

// ---------------------------------------------------------------------------
// The Neon client
// ---------------------------------------------------------------------------
function makeClient() {
  return createClient(env.neonUrl, { auth: { allowAnonymous: true } });
}

type NeonClient = ReturnType<typeof makeClient>;

const client: NeonClient | null = isBackendConfigured ? makeClient() : null;

/** Stands in for a query when the site is not connected: every call chains, and awaiting it yields NOT_CONFIGURED. */
function notConfigured(): any {
  const result = { data: null, error: NOT_CONFIGURED, count: null, status: 0, statusText: "" };
  const stub: any = new Proxy(function () {}, {
    get(_target, prop) {
      if (prop === "then") return (resolve: (v: unknown) => unknown) => resolve(result);
      return stub;
    },
    apply() {
      return stub;
    },
  });
  return stub;
}

/** The signed-in person's Neon Auth token (a JWT), or null. */
async function userToken(): Promise<string | null> {
  if (!client) return null;
  try {
    return await client.auth.getJWTToken(false);
  } catch {
    return null;
  }
}

function sessionEnded() {
  return new DbError("PGRST301", "Your session has ended. Please sign in again.");
}

// ---------------------------------------------------------------------------
// Files, through the "bayfront" Neon Function (functions/bayfront.ts)
// ---------------------------------------------------------------------------
async function callFunction(path: string, init: RequestInit = {}): Promise<{ response: Response | null; error: DbError | null }> {
  if (!client) return { response: null, error: NOT_CONFIGURED };
  if (!env.functionUrl) {
    return { response: null, error: new DbError("not_configured", "File storage is not connected. Set VITE_NEON_FUNCTION_URL (see the README).") };
  }
  const token = await userToken();
  if (!token) return { response: null, error: sessionEnded() };
  let response: Response;
  try {
    response = await fetch(`${env.functionUrl}${path}`, {
      ...init,
      headers: { ...(init.headers as Record<string, string>), Authorization: `Bearer ${token}` },
    });
  } catch {
    return { response: null, error: new DbError("network", "Could not reach the server. Check your connection and try again.") };
  }
  if (response.ok) return { response, error: null };
  const body = (await response.json().catch(() => null)) as { code?: string; message?: string; details?: string | null } | null;
  return {
    response: null,
    error: new DbError(body?.code ?? String(response.status), body?.message ?? `The server answered with an error (${response.status}). Please try again.`, body?.details ?? null),
  };
}

function bucket(name: string) {
  return {
    async upload(path: string, file: Blob, options: { contentType?: string; upsert?: boolean; cacheControl?: string } = {}) {
      const query = new URLSearchParams({ bucket: name, path, upsert: String(Boolean(options.upsert)) });
      const { response, error } = await callFunction(`/files/upload?${query}`, {
        method: "POST",
        headers: { "Content-Type": options.contentType || file.type || "application/octet-stream" },
        body: file,
      });
      if (error || !response) return { data: null, error };
      return { data: (await response.json()) as { path: string; fullPath: string; url: string | null }, error: null };
    },
    async remove(paths: string[]) {
      const { response, error } = await callFunction("/files/remove", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bucket: name, paths }),
      });
      if (error || !response) return { data: null, error };
      return { data: (await response.json()) as { name: string }[], error: null };
    },
    /** Removes stored files by the public address that upload returned. */
    async removeByUrl(urls: string[]) {
      const { response, error } = await callFunction("/files/remove", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bucket: name, urls }),
      });
      if (error || !response) return { data: null, error };
      return { data: (await response.json()) as { name: string }[], error: null };
    },
    /** Fetches a private file through the function, which checks who is asking. */
    async download(path: string) {
      const query = new URLSearchParams({ bucket: name, path });
      const { response, error } = await callFunction(`/files/download?${query}`);
      if (error || !response) return { data: null, error };
      return { data: await response.blob(), error: null };
    },
  };
}

// ---------------------------------------------------------------------------
// Sign-in
// ---------------------------------------------------------------------------
type AuthEvent = string;
type AuthListener = (event: AuthEvent, session: Session | null) => void;

/**
 * Neon Auth tells other tabs about sign-in changes but not the tab that made
 * them, so this tab's listeners are told here, after each change completes.
 */
const sameTabListeners = new Set<AuthListener>();
function notifySameTab(event: AuthEvent, session: Session | null) {
  for (const listener of sameTabListeners) {
    try {
      listener(event, session);
    } catch {
      // A listener's failure must not break sign-in.
    }
  }
}

function asSession(value: unknown): Session | null {
  const s = value as Session | null | undefined;
  return s?.user?.id ? s : null;
}

/** Turns Neon Auth's error into a DbError the pages already know how to show. */
function authError(e: unknown, fallback: string): DbError {
  const err = e as { code?: string; status?: number; message?: string } | null;
  const message = err?.message ?? "";
  if (/invalid (email or password|login credentials|password)/i.test(message) || err?.code === "invalid_credentials") {
    return new DbError("invalid_credentials", "The username or password is incorrect.");
  }
  if (/too many/i.test(message) || err?.status === 429) {
    return new DbError("too_many_attempts", "Too many unsuccessful attempts. Please wait a few minutes and try again.");
  }
  if (/fetch|network/i.test(message)) {
    return new DbError("network", "Could not reach the server. Check your connection and try again.");
  }
  return new DbError(err?.code ?? "auth_error", message || fallback);
}

const auth = {
  /** An error means the check failed (offline, server trouble), not that nobody is signed in. */
  async getSession(): Promise<{ data: { session: Session | null }; error: DbError | null }> {
    if (!client) return { data: { session: null }, error: null };
    try {
      const { data, error } = await client.auth.getSession();
      if (error) throw error;
      return { data: { session: asSession(data.session) }, error: null };
    } catch (e) {
      // The server answered that this sign-in is no longer valid.
      if ((e as { status?: number } | null)?.status === 401) return { data: { session: null }, error: null };
      return { data: { session: null }, error: authError(e, "Your session could not be checked.") };
    }
  },

  async getUser(): Promise<{ data: { user: DbUser | null }; error: DbError | null }> {
    const { data } = await auth.getSession();
    return { data: { user: data.session?.user ?? null }, error: null };
  },

  /** Reports sign-ins and sign-outs. For who is signed in at the start, use getSession. */
  onAuthStateChange(callback: AuthListener) {
    if (!client) return { data: { subscription: { unsubscribe: () => {} } } };
    const { data } = client.auth.onAuthStateChange((event, value) => {
      const session = asSession(value);
      // Neon Auth also sends INITIAL_SESSION with no session when its own check
      // fails, so only a real sign-out may report that nobody is signed in.
      if (event === "INITIAL_SESSION" || (!session && event !== "SIGNED_OUT")) return;
      callback(event, session);
    });
    sameTabListeners.add(callback);
    return {
      data: {
        subscription: {
          unsubscribe: () => {
            sameTabListeners.delete(callback);
            data.subscription.unsubscribe();
          },
        },
      },
    };
  },

  async signInWithPassword(credentials: { email: string; password: string }) {
    if (!client) return { data: { session: null, user: null }, error: NOT_CONFIGURED };
    const { data, error } = await client.auth.signInWithPassword({ email: credentials.email.trim().toLowerCase(), password: credentials.password });
    if (error) return { data: { session: null, user: null }, error: authError(error, "Sign-in failed. Please try again.") };
    const session = asSession(data.session);
    if (session) notifySameTab("SIGNED_IN", session);
    return { data: { session, user: session?.user ?? null }, error: null };
  },

  /** Creates a sign-in (used once, for the owner account) and signs in with it. */
  async signUp(details: { email: string; password: string; name: string }) {
    if (!client) return { error: NOT_CONFIGURED };
    const email = details.email.trim().toLowerCase();
    const { error } = await client.auth.signUp({ email, password: details.password, options: { data: { name: details.name } } });
    if (error) return { error: authError(error, "The account could not be created. Please try again.") };
    const { data } = await client.auth.getSession({ forceFetch: true });
    const session = asSession(data.session);
    if (!session) {
      const signIn = await auth.signInWithPassword({ email, password: details.password });
      if (signIn.error) return { error: signIn.error };
    } else {
      notifySameTab("SIGNED_IN", session);
    }
    return { error: null };
  },

  async signOut() {
    if (client) await client.auth.signOut();
    notifySameTab("SIGNED_OUT", null);
    return { error: null };
  },

  /** Signs this person out on every other browser and device. This one stays signed in. */
  async signOutOtherDevices(): Promise<{ error: DbError | null }> {
    if (!client) return { error: NOT_CONFIGURED };
    const fallback = "The other devices could not be signed out. Please try again.";
    try {
      const { error } = await client.auth.getBetterAuthInstance().revokeOtherSessions();
      return { error: error ? authError(error, fallback) : null };
    } catch (e) {
      return { error: authError(e, fallback) };
    }
  },

  /**
   * Changes the signed-in person's password. The current password is checked by
   * Neon Auth; other devices are signed out.
   */
  async changePassword(currentPassword: string, newPassword: string): Promise<{ error: DbError | null }> {
    if (!client) return { error: NOT_CONFIGURED };
    const { error } = await client.auth
      .getBetterAuthInstance()
      .changePassword({ currentPassword, newPassword, revokeOtherSessions: true });
    if (!error) return { error: null };
    if (error.code === "INVALID_PASSWORD" || /invalid password/i.test(error.message ?? "")) {
      return { error: new DbError("invalid_current_password", "That is not your current password.") };
    }
    return { error: authError(error, "The password could not be changed. Please try again.") };
  },
};

// ---------------------------------------------------------------------------
// The client
// ---------------------------------------------------------------------------
export const db = {
  from(table: string) {
    return client ? client.from(table) : notConfigured();
  },

  rpc(name: string, args: Record<string, unknown> = {}) {
    return client ? client.rpc(name, args) : notConfigured();
  },

  auth,

  storage: {
    from: bucket,
  },
};

export const MEDIA_BUCKET = "media";
export const RECEIPTS_BUCKET = "receipts";
