// Test helpers: an in-memory copy of the backend, driven through the same
// request handler the website uses.
import { createBackend } from "../local/runtime.mjs";

export class RequestError extends Error {
  constructor(error) {
    super(error.message);
    this.code = error.code;
    this.details = error.details;
  }
}

export function startBackend(options = {}) {
  const api = createBackend(options);

  function send(token, request) {
    const res = api.handle({ ...request, token });
    if (!res.ok) throw new RequestError(res.error);
    return res;
  }

  /** A caller: null for a website visitor, or a session token. */
  function as(token) {
    return {
      token,
      rpc: (name, args = {}) => send(token, { op: "rpc", name, args }).data,
      select: (table, query = {}) => send(token, { op: "select", table, select: "*", ...query }),
      rows: (table, query = {}) => send(token, { op: "select", table, select: "*", ...query }).data,
      insert: (table, values, select = "*") => send(token, { op: "insert", table, values, select, single: Array.isArray(values) ? null : "single" }).data,
      update: (table, values, filters) => send(token, { op: "update", table, values, filters, select: "*" }).data,
      remove: (table, filters) => send(token, { op: "delete", table, filters }),
      fn: (name, body) => send(token, { op: "function", name, body }).data,
      auth: (action, extra = {}) => send(token, { op: "auth", action, ...extra }).data,
      storage: (action, extra = {}) => send(token, { op: "storage", action, ...extra }).data,
    };
  }

  function signIn(email, password) {
    return send(null, { op: "auth", action: "signIn", email, password }).data.access_token;
  }

  return { api, as, signIn, tables: api.tables };
}

/** Runs fn and returns the error it throws (fails the test if it does not throw). */
export function failure(fn) {
  try {
    fn();
  } catch (e) {
    return e;
  }
  throw new Error("Expected an error, but the call succeeded.");
}

export const eq = (column, value) => ({ column, op: "eq", value });
