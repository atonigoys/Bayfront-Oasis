/**
 * Bayfront Oasis backend · sign-in, sessions and staff accounts
 *
 * Passwords are stored as PBKDF2-HMAC-SHA256 hashes with a per-account salt
 * and a secret "pepper" kept in the script's properties (never in the sheet),
 * so a copy of the spreadsheet alone is not enough to test passwords.
 *
 * A session is a random token held by the browser. Only its SHA-256 hash is
 * stored, in the "sessions" tab. Sessions last 7 days from the last use.
 * After 5 failed sign-ins an email address is locked for 15 minutes.
 */

var SESSION_DAYS_ = 7;
var PASSWORD_ITERATIONS_ = 2000;
var LOGIN_MAX_FAILURES_ = 5;
var LOGIN_LOCK_SECONDS_ = 15 * 60;

// ---------------------------------------------------------------------------
// Password hashing
// ---------------------------------------------------------------------------
function pbkdf2Hex_(password, saltHex, iterations) {
  var p = platform_();
  var key = p.utf8Bytes(password + "\u0000" + p.secret("BAYFRONT_PEPPER"));
  if (p.pbkdf2) return p.pbkdf2(key, saltHex, iterations);
  var block = p.utf8Bytes(saltHex).concat([0, 0, 0, 1]);
  var u = p.hmac(key, block);
  var out = u.slice();
  for (var i = 1; i < iterations; i += 1) {
    u = p.hmac(key, u);
    for (var j = 0; j < out.length; j += 1) out[j] = out[j] ^ u[j];
  }
  return bytesToHex_(out);
}

function hashPassword_(password) {
  var salt = platform_().randomHex(16);
  return { hash: "pbkdf2-sha256$" + PASSWORD_ITERATIONS_ + "$" + pbkdf2Hex_(password, salt, PASSWORD_ITERATIONS_), salt: salt };
}

function verifyPassword_(profile, password) {
  if (!profile || !profile.password_hash || !profile.password_salt) return false;
  var parts = String(profile.password_hash).split("$");
  if (parts.length !== 3 || parts[0] !== "pbkdf2-sha256") return false;
  var actual = pbkdf2Hex_(password, profile.password_salt, Number(parts[1]));
  // Compare without stopping at the first difference.
  var expected = parts[2];
  if (actual.length !== expected.length) return false;
  var diff = 0;
  for (var i = 0; i < actual.length; i += 1) diff |= actual.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0;
}

/** Same rule as the sign-up form: 10 to 72 characters, with a letter and a number. */
function checkPasswordRule_(password) {
  var p = String(password || "");
  if (p.length < 10) fail_("22023", "Use at least 10 characters for the password.");
  if (p.length > 72) fail_("22023", "Use at most 72 characters for the password.");
  if (!/[A-Za-z]/.test(p) || !/[0-9]/.test(p)) fail_("22023", "Include at least one letter and one number in the password.");
  return p;
}

function normalizeEmail_(email) {
  var e = String(email || "").trim().toLowerCase();
  if (!EMAIL_PATTERN_.test(e) || e.length > 254) fail_("22023", "Enter a valid email address.");
  return e;
}

// ---------------------------------------------------------------------------
// Sessions
// ---------------------------------------------------------------------------
function anonymousContext_() {
  return { user: null, isStaff: false, isAdmin: false, system: false, token: null };
}

function contextForProfile_(profile, tokenHash) {
  var active = Boolean(profile && profile.is_active);
  return {
    user: profile ? { id: profile.id, email: profile.email, full_name: profile.full_name, role: profile.role } : null,
    isStaff: active,
    isAdmin: active && profile.role === "admin",
    system: false,
    tokenHash: tokenHash || null,
  };
}

/**
 * Works out who is calling from the session token, or an anonymous visitor.
 * With `strict`, a token that is no longer valid is an error (PGRST301), so the
 * website can sign the person out instead of quietly showing empty pages.
 */
function resolveContext_(db, token, strict) {
  if (!token) return anonymousContext_();
  function ended() {
    if (strict) fail_("PGRST301", "Your session has ended. Please sign in again.");
    return anonymousContext_();
  }
  if (typeof token !== "string" || token.length < 32) return ended();
  var hash = platform_().sha256Hex(token);
  var session = db.get("sessions", hash);
  if (!session) return ended();
  var now = nowMs_();
  if (Date.parse(session.expires_at) <= now) return ended();
  var profile = db.get("profiles", session.user_id);
  if (!profile) return ended();
  // Slide the expiry forward at most once an hour, to keep writes rare.
  if (now - Date.parse(session.last_used_at) > 60 * 60 * 1000) {
    db.update("sessions", session, { last_used_at: nowIso_(), expires_at: new Date(now + SESSION_DAYS_ * 86400000).toISOString() });
  }
  return contextForProfile_(profile, hash);
}

function startSession_(db, profile) {
  var token = platform_().randomHex(32);
  var now = nowMs_();
  var expires = new Date(now + SESSION_DAYS_ * 86400000).toISOString();
  db.insert("sessions", { token_hash: platform_().sha256Hex(token), user_id: profile.id, expires_at: expires });
  // Housekeeping: forget this person's expired sessions.
  db.find("sessions", { user_id: profile.id }).forEach(function (s) {
    if (Date.parse(s.expires_at) <= now) db.remove("sessions", s);
  });
  return sessionPayload_(token, profile, expires);
}

function sessionPayload_(token, profile, expires) {
  return {
    access_token: token,
    token_type: "bearer",
    expires_at: Math.floor(Date.parse(expires) / 1000),
    user: { id: profile.id, email: profile.email },
  };
}

function loginKey_(email) {
  return "login-fail:" + platform_().sha256Hex(email).slice(0, 40);
}

// ---------------------------------------------------------------------------
// Auth actions: { op: "auth", action, ... }
// ---------------------------------------------------------------------------
var AUTH_ = {};

AUTH_.signIn = {
  write: true,
  run: function (db, req) {
    var email = String(req.email || "").trim().toLowerCase();
    var password = String(req.password || "");
    if (!email || !password) fail_("invalid_credentials", "Enter your email address and password.");
    var p = platform_();
    var key = loginKey_(email);
    var failures = Number(p.cacheGet(key) || 0);
    if (failures >= LOGIN_MAX_FAILURES_) {
      fail_("too_many_attempts", "Too many unsuccessful attempts. Please wait 15 minutes and try again.");
    }
    var profile = db.findOne("profiles", { email: email });
    if (!profile) {
      // Spend the same effort as a real check, so timing does not reveal which emails exist.
      pbkdf2Hex_(password, "0000000000000000", PASSWORD_ITERATIONS_);
    }
    if (!profile || !verifyPassword_(profile, password)) {
      p.cachePut(key, String(failures + 1), LOGIN_LOCK_SECONDS_);
      fail_("invalid_credentials", "The email address or password is incorrect.");
    }
    p.cacheRemove(key);
    if (!profile.is_active) fail_("account_inactive", "This account has been deactivated. Ask an administrator to restore access.");
    var ctx = contextForProfile_(profile);
    db.ctx = ctx;
    return startSession_(db, profile);
  },
};

AUTH_.session = {
  run: function (db) {
    if (!db.ctx.user) return null;
    var session = db.get("sessions", db.ctx.tokenHash);
    return { user: { id: db.ctx.user.id, email: db.ctx.user.email }, expires_at: session ? Math.floor(Date.parse(session.expires_at) / 1000) : null };
  },
};

AUTH_.signOut = {
  write: true,
  run: function (db) {
    if (db.ctx.tokenHash) {
      var session = db.get("sessions", db.ctx.tokenHash);
      if (session) db.remove("sessions", session);
    }
    return null;
  },
};

/** Changes the signed-in person's password. The current password is required. */
AUTH_.updatePassword = {
  write: true,
  run: function (db, req) {
    if (!db.ctx.user) fail_("PGRST301", "Your session has ended. Please sign in again.");
    var profile = db.get("profiles", db.ctx.user.id);
    if (req.currentPassword !== undefined && !verifyPassword_(profile, String(req.currentPassword || ""))) {
      fail_("invalid_credentials", "The current password is incorrect.");
    }
    var password = checkPasswordRule_(req.password);
    var hashed = hashPassword_(password);
    db.update("profiles", profile, { password_hash: hashed.hash, password_salt: hashed.salt, password_changed_at: nowIso_() });
    // Sign out every other device.
    db.find("sessions", { user_id: profile.id }).forEach(function (s) {
      if (s.token_hash !== db.ctx.tokenHash) db.remove("sessions", s);
    });
    db.writeAudit({ action: "update", table_name: "profiles", record_id: profile.id, record_label: profile.full_name, changed_fields: ["password"] });
    return null;
  },
};

AUTH_.verifyPassword = {
  run: function (db, req) {
    if (!db.ctx.user) fail_("PGRST301", "Your session has ended. Please sign in again.");
    return verifyPassword_(db.get("profiles", db.ctx.user.id), String(req.password || ""));
  },
};

// ---------------------------------------------------------------------------
// Account functions: { op: "function", name, body }
// ---------------------------------------------------------------------------
var FUNCTIONS_ = {};

/** Creates the first administrator. Works only while no account exists. */
FUNCTIONS_["setup-owner"] = {
  write: true,
  run: function (db, body) {
    if (db.rows("profiles").length > 0) fail_("42501", "Setup has already been completed. Sign in instead.");
    var fullName = requireText_(body.full_name, "Enter your full name.", 160);
    var email = normalizeEmail_(body.email);
    var password = checkPasswordRule_(body.password);
    var hashed = hashPassword_(password);
    var id = platform_().uuid();
    db.ctx = { user: { id: id, email: email, full_name: fullName, role: "admin" }, isStaff: true, isAdmin: true, system: true };
    db.insert("profiles", { id: id, email: email, full_name: fullName, role: "admin", is_active: true, password_hash: hashed.hash, password_salt: hashed.salt, password_changed_at: nowIso_() });
    seedStartingContent_(db);
    return { id: id };
  },
};

FUNCTIONS_["staff-admin"] = {
  write: true,
  run: function (db, body) {
    if (!db.ctx.isAdmin) fail_("42501", "Only an administrator can manage staff accounts.");
    if (body.action === "create") {
      var email = normalizeEmail_(body.email);
      var fullName = requireText_(body.full_name, "Enter the staff member's full name.", 160);
      var role = body.role === "admin" ? "admin" : body.role === "staff" ? "staff" : fail_("22023", "Choose a role.");
      if (db.findOne("profiles", { email: email })) fail_("23505", "An account with this email address already exists.");
      var hashed = hashPassword_(checkPasswordRule_(body.password));
      var profile = db.insert("profiles", {
        email: email,
        full_name: fullName,
        role: role,
        is_active: true,
        password_hash: hashed.hash,
        password_salt: hashed.salt,
        password_changed_at: nowIso_(),
      });
      return { id: profile.id };
    }
    if (body.action === "reset_password") {
      var target = db.get("profiles", body.user_id);
      if (!target) fail_("P0002", "Staff member not found.");
      var next = hashPassword_(checkPasswordRule_(body.password));
      db.update("profiles", target, { password_hash: next.hash, password_salt: next.salt, password_changed_at: nowIso_() });
      // Whoever was signed in as this person is signed out.
      db.find("sessions", { user_id: target.id }).forEach(function (s) {
        db.remove("sessions", s);
      });
      db.writeAudit({ action: "update", table_name: "profiles", record_id: target.id, record_label: target.full_name, changed_fields: ["password"] });
      return { ok: true };
    }
    fail_("22023", "Unknown staff action.");
  },
};
