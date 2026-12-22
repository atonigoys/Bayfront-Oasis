/**
 * Bayfront Oasis backend · core helpers
 *
 * This code runs in two places:
 *   - Google Apps Script, attached to the Google Sheet that holds the data
 *     (deployed as a web app; see backend/README.md), and
 *   - Node.js, for local development and the automated tests
 *     (backend/local/runtime.mjs supplies the same platform services).
 *
 * Everything is plain functions and objects in one global scope, the way Apps
 * Script loads files. Nothing runs at load time except declarations.
 * Syntax is kept to what the Apps Script V8 runtime accepts.
 */

/* global LOCAL_PLATFORM, Utilities, LockService, CacheService, PropertiesService */

// ---------------------------------------------------------------------------
// Errors. `code` follows PostgreSQL/PostgREST conventions so the website can
// treat every backend the same way:
//   22023 invalid input        23502 missing value      23503 still referenced
//   23505 duplicate            23514 rule not met       42501 not allowed
//   P0002 not found            PGRST116 not exactly one row
//   PGRST301 not signed in / session expired
// ---------------------------------------------------------------------------
function ApiError(code, message, details) {
  this.name = "ApiError";
  this.code = code;
  this.message = message;
  this.details = details || null;
}
ApiError.prototype = Object.create(Error.prototype);
ApiError.prototype.constructor = ApiError;

function fail_(code, message, details) {
  throw new ApiError(code, message, details);
}

// ---------------------------------------------------------------------------
// Platform services (Apps Script or Node)
// ---------------------------------------------------------------------------
var platform_cached_ = null;

function platform_() {
  if (platform_cached_) return platform_cached_;
  if (typeof LOCAL_PLATFORM !== "undefined" && LOCAL_PLATFORM) {
    platform_cached_ = LOCAL_PLATFORM;
  } else {
    platform_cached_ = gasPlatform_();
  }
  return platform_cached_;
}

function bytesToHex_(bytes) {
  var out = "";
  for (var i = 0; i < bytes.length; i += 1) {
    var b = bytes[i] < 0 ? bytes[i] + 256 : bytes[i];
    out += (b < 16 ? "0" : "") + b.toString(16);
  }
  return out;
}

function gasPlatform_() {
  return {
    kind: "apps-script",
    uuid: function () {
      return Utilities.getUuid();
    },
    now: function () {
      return new Date();
    },
    sha256Hex: function (text) {
      return bytesToHex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, text, Utilities.Charset.UTF_8));
    },
    /** HMAC-SHA256 over byte arrays (signed bytes, as Apps Script uses). */
    hmac: function (keyBytes, messageBytes) {
      return Utilities.computeHmacSha256Signature(messageBytes, keyBytes);
    },
    utf8Bytes: function (text) {
      return Utilities.newBlob(text).getBytes();
    },
    randomHex: function (bytes) {
      var out = "";
      while (out.length < bytes * 2) out += Utilities.getUuid().replace(/-/g, "");
      return out.slice(0, bytes * 2);
    },
    withLock: function (fn) {
      var lock = LockService.getScriptLock();
      if (!lock.tryLock(30000)) fail_("55P03", "The system is busy. Please try again in a moment.");
      try {
        return fn();
      } finally {
        lock.releaseLock();
      }
    },
    cacheGet: function (key) {
      return CacheService.getScriptCache().get(key);
    },
    cachePut: function (key, value, seconds) {
      CacheService.getScriptCache().put(key, value, seconds);
    },
    cacheRemove: function (key) {
      CacheService.getScriptCache().remove(key);
    },
    secret: function (name) {
      var props = PropertiesService.getScriptProperties();
      var value = props.getProperty(name);
      if (!value) {
        value = Utilities.getUuid().replace(/-/g, "") + Utilities.getUuid().replace(/-/g, "");
        props.setProperty(name, value);
      }
      return value;
    },
    adapter: function () {
      return sheetAdapter_();
    },
    files: function () {
      return driveFiles_();
    },
  };
}

// ---------------------------------------------------------------------------
// Values
// ---------------------------------------------------------------------------
function isBlank_(value) {
  return value === null || value === undefined || (typeof value === "string" && value.trim() === "");
}

function trimOrNull_(value) {
  if (value === null || value === undefined) return null;
  var s = String(value).trim();
  return s === "" ? null : s;
}

function digitsOnly_(value) {
  return String(value === null || value === undefined ? "" : value).replace(/\D/g, "");
}

function clone_(value) {
  return value === undefined ? undefined : JSON.parse(JSON.stringify(value));
}

function plural_(count, singular, pluralForm) {
  return count + " " + (count === 1 ? singular : pluralForm || singular + "s");
}

function titleCase_(value) {
  var s = String(value || "");
  return s.charAt(0).toUpperCase() + s.slice(1);
}

// ---------------------------------------------------------------------------
// Money: integer centavos, rounding half away from zero, like PostgreSQL numeric.
// ---------------------------------------------------------------------------
function cents_(amount) {
  var n = Number(amount);
  if (!isFinite(n)) return 0;
  var scaled = n * 100;
  var rounded = Math.round(Math.abs(scaled) + 1e-7);
  return scaled < 0 ? -rounded : rounded;
}

function fromCents_(cents) {
  return cents / 100;
}

/** Rounds to two decimals the same way the database rounds numeric(12,2). */
function round2_(amount) {
  return fromCents_(cents_(amount));
}

function sumCents_(rows, pick) {
  var total = 0;
  for (var i = 0; i < rows.length; i += 1) total += cents_(pick(rows[i]));
  return total;
}

function hasMoreThanTwoDecimals_(amount) {
  var n = Number(amount);
  return Math.abs(n * 100 - Math.round(n * 100)) > 1e-6;
}

function peso_(amount) {
  var n = Number(amount || 0);
  var fixed = Math.abs(n).toFixed(2).split(".");
  var whole = fixed[0].replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return (n < 0 ? "-" : "") + "₱" + whole + "." + fixed[1];
}

// ---------------------------------------------------------------------------
// Dates. The business runs on Philippine time (UTC+8, no daylight saving).
// ---------------------------------------------------------------------------
var MANILA_OFFSET_MS_ = 8 * 60 * 60 * 1000;

function nowIso_() {
  return platform_().now().toISOString();
}

function nowMs_() {
  return platform_().now().getTime();
}

/** Calendar date in Manila for an instant (Date, ISO string or epoch ms). */
function manilaDate_(instant) {
  var ms = instant === undefined ? nowMs_() : instant instanceof Date ? instant.getTime() : new Date(instant).getTime();
  return new Date(ms + MANILA_OFFSET_MS_).toISOString().slice(0, 10);
}

function today_() {
  return manilaDate_();
}

/** Instant (ISO) for a Manila calendar date and wall-clock time. */
function manilaInstant_(isoDate, time) {
  var t = time || "00:00:00";
  if (t.length === 5) t += ":00";
  return new Date(Date.parse(isoDate + "T" + t + "Z") - MANILA_OFFSET_MS_).toISOString();
}

function isIsoDate_(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  var d = new Date(value + "T00:00:00Z");
  return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

function addDays_(isoDate, days) {
  var d = new Date(isoDate + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function addMonths_(isoDate, months) {
  var d = new Date(isoDate + "T00:00:00Z");
  var day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + months);
  var last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return d.toISOString().slice(0, 10);
}

function diffDays_(from, to) {
  return Math.round((Date.parse(to + "T00:00:00Z") - Date.parse(from + "T00:00:00Z")) / 86400000);
}

/** ISO weekday, Monday = 1 … Sunday = 7. */
function isoWeekday_(isoDate) {
  var dow = new Date(isoDate + "T00:00:00Z").getUTCDay();
  return dow === 0 ? 7 : dow;
}

/** First day of the bucket (Monday-first weeks) containing the date. */
function truncDate_(isoDate, bucket) {
  if (bucket === "day") return isoDate;
  if (bucket === "week") return addDays_(isoDate, 1 - isoWeekday_(isoDate));
  if (bucket === "month") return isoDate.slice(0, 8) + "01";
  if (bucket === "year") return isoDate.slice(0, 5) + "01-01";
  fail_("22023", 'Unknown grouping "' + bucket + '".');
}

function nextBucket_(isoDate, bucket) {
  if (bucket === "day") return addDays_(isoDate, 1);
  if (bucket === "week") return addDays_(isoDate, 7);
  if (bucket === "month") return addMonths_(isoDate, 1);
  return addMonths_(isoDate, 12);
}

var MONTHS_SHORT_ = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "Dec 21, 2026" */
function formatDateShort_(isoDate) {
  var parts = isoDate.split("-");
  return MONTHS_SHORT_[Number(parts[1]) - 1] + " " + Number(parts[2]) + ", " + parts[0];
}

function normalizeTime_(value) {
  if (isBlank_(value)) return null;
  var m = String(value).trim().match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?/);
  if (!m) fail_("22023", "Enter a valid time.");
  var h = Number(m[1]);
  var min = Number(m[2]);
  var sec = Number(m[3] || 0);
  if (h > 23 || min > 59 || sec > 59) fail_("22023", "Enter a valid time.");
  return (h < 10 ? "0" : "") + h + ":" + m[2] + ":" + (sec < 10 ? "0" : "") + sec;
}

function normalizeTimestamp_(value) {
  if (isBlank_(value)) return null;
  var d = value instanceof Date ? value : new Date(value);
  if (isNaN(d.getTime())) fail_("22023", "Enter a valid date and time.");
  return d.toISOString();
}

// ---------------------------------------------------------------------------
// Validation helpers
// ---------------------------------------------------------------------------
var EMAIL_PATTERN_ = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

function requireText_(value, message, max) {
  var s = trimOrNull_(value);
  if (s === null) fail_("22023", message);
  if (max && s.length > max) fail_("22023", message);
  return s;
}

function requireAmount_(value, message) {
  var n = Number(value);
  if (value === null || value === undefined || value === "" || !isFinite(n)) fail_("22023", message);
  return n;
}
