/**
 * Bayfront Oasis backend · request router
 *
 * Every call from the website is one JSON object:
 *   { op: "select" | "insert" | "update" | "upsert" | "delete", table, ... }
 *   { op: "rpc", name, args }
 *   { op: "auth", action, ... }
 *   { op: "function", name, body }
 *   { op: "storage", action, bucket, ... }
 * plus "token", the session token of a signed-in staff member, if any.
 *
 * The answer is always { ok, data, count } or { ok: false, error: { code, message, details } }.
 *
 * Requests that change data run one at a time (a script lock), against data
 * read inside the lock, and are written back only if every step succeeded.
 */

var TABLE_OPS_ = { select: apiSelect_, insert: apiInsert_, update: apiUpdate_, upsert: apiUpsert_, delete: apiDelete_ };

function routeFor_(req) {
  if (!req || typeof req !== "object") fail_("22023", "The request could not be read.");
  var op = req.op;
  if (TABLE_OPS_[op]) {
    if (typeof req.table !== "string") fail_("22023", "Name a table.");
    return {
      write: op !== "select",
      run: function (db) {
        return TABLE_OPS_[op](db, req);
      },
    };
  }
  var registry = { rpc: RPC_, auth: AUTH_, function: FUNCTIONS_, storage: STORAGE_ }[op];
  if (!registry) fail_("22023", 'Unknown request type "' + op + '".');
  var name = op === "rpc" || op === "function" ? req.name : req.action;
  if (typeof name !== "string" || !Object.prototype.hasOwnProperty.call(registry, name)) {
    fail_(op === "rpc" ? "PGRST202" : "404", 'There is no "' + name + '" ' + (op === "rpc" ? "function" : "action") + ".");
  }
  var entry = registry[name];
  return {
    write: Boolean(entry.write),
    run: function (db) {
      var input = op === "rpc" ? req.args || {} : op === "function" ? req.body || {} : req;
      var data = entry.run(db, input);
      return { data: data === undefined ? null : data, count: null };
    },
  };
}

function errorPayload_(e) {
  if (e instanceof ApiError || (e && e.name === "ApiError")) {
    return { code: String(e.code), message: e.message, details: e.details || null };
  }
  var detail = e && e.stack ? String(e.stack) : String(e);
  if (typeof console !== "undefined") console.error(detail);
  var local = platform_().kind === "local";
  return { code: "XX000", message: "Something went wrong on the server. Please try again.", details: local ? detail : null };
}

/** Handles one request and always returns a JSON-ready answer. */
function handleRequest_(req) {
  try {
    var route = routeFor_(req);
    var p = platform_();
    var token = req.token || null;
    // Signing in never depends on an earlier session; auth actions treat an ended session as none.
    if (req.op === "auth" && req.action === "signIn") token = null;
    var strict = req.op !== "auth";

    function execute() {
      var db = new Db(p.adapter(), anonymousContext_());
      db.ctx = resolveContext_(db, token, strict);
      var result = route.run(db);
      if (db.isDirty()) db.commit();
      return result;
    }

    var result;
    if (route.write) {
      result = p.withLock(execute);
    } else {
      // Reads run without the lock. If one needs a write (refreshing a
      // session's expiry), that alone is done under the lock afterwards.
      var db = new Db(p.adapter(), anonymousContext_());
      db.ctx = resolveContext_(db, token, strict);
      result = route.run(db);
      if (db.isDirty()) {
        p.withLock(function () {
          var again = new Db(p.adapter(), anonymousContext_());
          resolveContext_(again, token);
          if (again.isDirty()) again.commit();
        });
      }
    }
    return { ok: true, data: result.data, count: result.count === undefined ? null : result.count };
  } catch (e) {
    return { ok: false, data: null, count: null, error: errorPayload_(e) };
  }
}
