/**
 * Bayfront Oasis · backend for Google Apps Script
 *
 * Generated from backend/src by `npm run backend:build`. Do not edit here:
 * change the files in backend/src and build again, so the version tested on
 * the computer and the version running in Google stay the same.
 *
 * Setup: see backend/README.md.
 */

// ===== 00_core.js ============================================================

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

// ===== 10_schema.js ==========================================================

/**
 * Bayfront Oasis backend · tables, relationships and access rules
 *
 * Each table is one tab of the Google Sheet (row 1 holds the column names).
 * The access rules here are enforced on every request:
 *   read      which rows a caller may see
 *   insert    who may add rows, and which columns they may set
 *   update    who may change rows, and which columns they may change
 *   remove    who may delete rows
 * Sales, sale items and payments have no insert/update/delete rule at all:
 * they change only through the business functions in 30_business.js.
 *
 * Column types: uuid text int num bool date time ts json. A trailing "!" means
 * the column may not be empty.
 */

var SCHEMA_CACHE_ = null;

var ANYONE_ = function () {
  return true;
};
var STAFF_ = function (ctx) {
  return ctx.isStaff;
};
var ADMIN_ = function (ctx) {
  return ctx.isAdmin;
};
var NOW_ = function () {
  return nowIso_();
};
var TODAY_ = function () {
  return today_();
};

function schema_() {
  if (!SCHEMA_CACHE_) SCHEMA_CACHE_ = buildSchema_();
  return SCHEMA_CACHE_;
}

function table_(name) {
  var t = schema_().tables[name];
  if (!t) fail_("42P01", 'There is no table called "' + name + '".');
  return t;
}

function buildSchema_() {
  var tables = {};
  function define(def) {
    def.key = def.key || "id";
    def.hidden = def.hidden || [];
    def.computed = def.computed || [];
    def.refs = def.refs || {};
    def.unique = def.unique || [];
    def.defaults = def.defaults || {};
    def.types = {};
    def.notNull = {};
    def.columnNames = [];
    Object.keys(def.columns).forEach(function (col) {
      var spec = def.columns[col];
      var required = spec.charAt(spec.length - 1) === "!";
      def.types[col] = required ? spec.slice(0, -1) : spec;
      def.notNull[col] = required;
      def.columnNames.push(col);
    });
    tables[def.name] = def;
  }

  // ---- Staff accounts --------------------------------------------------------
  define({
    name: "profiles",
    columns: {
      id: "uuid!",
      email: "text!",
      full_name: "text!",
      role: "text!",
      is_active: "bool!",
      last_seen_at: "ts",
      password_hash: "text",
      password_salt: "text",
      password_changed_at: "ts",
      created_at: "ts!",
      updated_at: "ts!",
    },
    hidden: ["password_hash", "password_salt", "password_changed_at"],
    defaults: { full_name: "", role: "staff", is_active: true, created_at: NOW_, updated_at: NOW_ },
    unique: [["email"]],
    timestamps: true,
    audit: true,
    auditIgnore: ["last_seen_at", "password_hash", "password_salt", "password_changed_at"],
    read: function (ctx, row) {
      return ctx.isStaff || (ctx.user && ctx.user.id === row.id);
    },
    update: {
      allow: function (ctx, row) {
        return ctx.isAdmin || (ctx.user && ctx.user.id === row.id);
      },
      columns: ["full_name", "role", "is_active", "last_seen_at"],
    },
    check: function (row) {
      if (row.role !== "admin" && row.role !== "staff") fail_("23514", "Choose a valid role.");
      if (!EMAIL_PATTERN_.test(row.email)) fail_("23514", "Enter a valid email address.");
    },
    hooks: { beforeUpdate: profilesBeforeUpdate_ },
  });

  define({
    name: "sessions",
    key: "token_hash",
    columns: { token_hash: "text!", user_id: "uuid!", expires_at: "ts!", last_used_at: "ts!", created_at: "ts!" },
    internal: true,
    defaults: { created_at: NOW_, last_used_at: NOW_ },
    refs: { user_id: ["profiles", "cascade"] },
  });

  // ---- Customers -------------------------------------------------------------
  define({
    name: "customers",
    columns: {
      id: "uuid!",
      full_name: "text!",
      phone: "text",
      phone_digits: "text",
      email: "text",
      address: "text",
      notes: "text",
      is_sample: "bool!",
      created_by: "uuid",
      created_at: "ts!",
      updated_at: "ts!",
    },
    computed: ["phone_digits"],
    defaults: { is_sample: false, created_at: NOW_, updated_at: NOW_ },
    refs: { created_by: ["profiles", "setNull"] },
    timestamps: true,
    audit: true,
    read: STAFF_,
    insert: { allow: STAFF_, columns: ["full_name", "phone", "email", "address", "notes"] },
    update: { allow: STAFF_, columns: ["full_name", "phone", "email", "address", "notes"] },
    remove: { allow: ADMIN_ },
    check: function (row) {
      if (isBlank_(row.full_name) || row.full_name.trim().length > 160) fail_("23514", "Enter the customer's name (up to 160 characters).");
      if (row.phone && row.phone.length > 40) fail_("23514", "Keep the contact number under 40 characters.");
      if (row.email && row.email.length > 254) fail_("23514", "Keep the email address under 254 characters.");
    },
    hooks: {
      beforeInsert: function (db, row) {
        row.phone_digits = digitsOnly_(row.phone) || null;
        if (db.ctx.user) row.created_by = db.ctx.user.id;
      },
      beforeUpdate: function (db, old, row) {
        row.phone_digits = digitsOnly_(row.phone) || null;
      },
    },
  });

  // ---- Events and packages ---------------------------------------------------
  define({
    name: "event_types",
    columns: {
      id: "uuid!",
      slug: "text!",
      name: "text!",
      summary: "text!",
      description: "text!",
      image_url: "text",
      min_guests: "int",
      max_guests: "int",
      is_published: "bool!",
      sort_order: "int!",
      created_at: "ts!",
      updated_at: "ts!",
    },
    defaults: { summary: "", description: "", is_published: true, sort_order: 0, created_at: NOW_, updated_at: NOW_ },
    unique: [["slug"]],
    timestamps: true,
    audit: true,
    read: function (ctx, row) {
      return row.is_published || ctx.isStaff;
    },
    insert: { allow: ADMIN_, columns: "all" },
    update: { allow: ADMIN_, columns: "all" },
    remove: { allow: ADMIN_ },
    check: function (row) {
      if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(row.slug || "")) fail_("23514", "The web address may use lowercase letters, numbers and single hyphens.");
      if (isBlank_(row.name) || row.name.length > 120) fail_("23514", "Enter a name (up to 120 characters).");
      checkGuestRange_(row);
    },
  });

  define({
    name: "event_packages",
    columns: {
      id: "uuid!",
      event_type_id: "uuid!",
      name: "text!",
      description: "text!",
      price: "num",
      price_basis: "text!",
      min_guests: "int",
      max_guests: "int",
      inclusions: "json!",
      is_active: "bool!",
      is_sample: "bool!",
      sort_order: "int!",
      created_at: "ts!",
      updated_at: "ts!",
    },
    defaults: {
      description: "",
      price_basis: "per_event",
      inclusions: function () {
        return [];
      },
      is_active: true,
      is_sample: false,
      sort_order: 0,
      created_at: NOW_,
      updated_at: NOW_,
    },
    refs: { event_type_id: ["event_types", "cascade"] },
    timestamps: true,
    audit: true,
    read: function (ctx, row, db) {
      if (ctx.isStaff) return true;
      if (!row.is_active || row.is_sample) return false;
      var type = db.get("event_types", row.event_type_id);
      return Boolean(type && type.is_published);
    },
    insert: { allow: ADMIN_, columns: "all" },
    update: { allow: ADMIN_, columns: "all" },
    remove: { allow: ADMIN_ },
    check: function (row) {
      if (isBlank_(row.name) || row.name.length > 160) fail_("23514", "Enter a package name (up to 160 characters).");
      if (row.price !== null && row.price < 0) fail_("23514", "The price cannot be negative.");
      if (row.price_basis !== "per_event" && row.price_basis !== "per_guest") fail_("23514", "Choose how the price is charged.");
      if (!Array.isArray(row.inclusions)) fail_("23514", "Inclusions must be a list.");
      checkGuestRange_(row);
    },
  });

  // ---- Menu --------------------------------------------------------------------
  define({
    name: "product_categories",
    columns: {
      id: "uuid!",
      name: "text!",
      kind: "text!",
      description: "text!",
      sort_order: "int!",
      is_active: "bool!",
      is_sample: "bool!",
      created_at: "ts!",
      updated_at: "ts!",
    },
    defaults: { kind: "food", description: "", sort_order: 0, is_active: true, is_sample: false, created_at: NOW_, updated_at: NOW_ },
    timestamps: true,
    audit: true,
    read: function (ctx, row) {
      return (row.is_active && !row.is_sample) || ctx.isStaff;
    },
    insert: { allow: STAFF_, columns: "all" },
    update: { allow: STAFF_, columns: "all" },
    remove: { allow: ADMIN_ },
    check: function (row) {
      if (isBlank_(row.name) || row.name.length > 120) fail_("23514", "Enter a category name (up to 120 characters).");
      if (["food", "beverage", "other"].indexOf(row.kind) === -1) fail_("23514", "Choose a valid kind.");
    },
  });

  define({
    name: "products",
    columns: {
      id: "uuid!",
      category_id: "uuid!",
      name: "text!",
      description: "text!",
      price: "num!",
      image_url: "text",
      is_available: "bool!",
      is_published: "bool!",
      is_sample: "bool!",
      sort_order: "int!",
      created_at: "ts!",
      updated_at: "ts!",
    },
    defaults: { description: "", is_available: true, is_published: true, is_sample: false, sort_order: 0, created_at: NOW_, updated_at: NOW_ },
    refs: { category_id: ["product_categories", "restrict"] },
    timestamps: true,
    audit: true,
    read: function (ctx, row) {
      return (row.is_published && !row.is_sample) || ctx.isStaff;
    },
    insert: { allow: STAFF_, columns: "all" },
    update: { allow: STAFF_, columns: "all" },
    remove: { allow: ADMIN_ },
    check: function (row) {
      if (isBlank_(row.name) || row.name.length > 160) fail_("23514", "Enter an item name (up to 160 characters).");
      if (!(row.price >= 0)) fail_("23514", "The price cannot be negative.");
    },
  });

  // ---- Reservations ----------------------------------------------------------------
  var bookingColumns = [
    "customer_id",
    "contact_name",
    "contact_phone",
    "contact_email",
    "reservation_type",
    "event_type_id",
    "package_id",
    "event_date",
    "start_time",
    "end_time",
    "guest_count",
    "status",
    "special_requests",
    "internal_notes",
    "quoted_total",
    "deposit_required",
    "source",
    "cancelled_reason",
  ];
  define({
    name: "bookings",
    columns: {
      id: "uuid!",
      reference: "text!",
      customer_id: "uuid!",
      contact_name: "text!",
      contact_phone: "text!",
      contact_email: "text",
      reservation_type: "text!",
      event_type_id: "uuid",
      package_id: "uuid",
      event_date: "date!",
      start_time: "time!",
      end_time: "time",
      guest_count: "int!",
      status: "text!",
      special_requests: "text",
      internal_notes: "text",
      quoted_total: "num",
      deposit_required: "num!",
      amount_paid: "num!",
      source: "text!",
      sale_id: "uuid",
      cancelled_reason: "text",
      is_sample: "bool!",
      created_by: "uuid",
      created_at: "ts!",
      updated_at: "ts!",
    },
    defaults: { status: "pending", deposit_required: 0, amount_paid: 0, source: "staff", is_sample: false, created_at: NOW_, updated_at: NOW_ },
    refs: {
      customer_id: ["customers", "restrict"],
      event_type_id: ["event_types", "setNull"],
      package_id: ["event_packages", "setNull"],
      sale_id: ["sales", "setNull"],
      created_by: ["profiles", "setNull"],
    },
    unique: [["reference"], ["sale_id"]],
    timestamps: true,
    audit: true,
    read: STAFF_,
    insert: { allow: STAFF_, columns: bookingColumns },
    update: { allow: STAFF_, columns: bookingColumns },
    remove: { allow: ADMIN_ },
    check: function (row) {
      if (isBlank_(row.contact_name) || row.contact_name.length > 160) fail_("23514", "Enter the contact name.");
      if (isBlank_(row.contact_phone) || row.contact_phone.trim().length < 5 || row.contact_phone.length > 40) fail_("23514", "Enter a valid contact number.");
      if (row.contact_email && row.contact_email.length > 254) fail_("23514", "Enter a valid email address.");
      if (row.reservation_type !== "dining" && row.reservation_type !== "event") fail_("23514", "Choose a reservation type.");
      if (["pending", "confirmed", "completed", "cancelled"].indexOf(row.status) === -1) fail_("23514", "Choose a valid status.");
      if (["website", "staff", "phone", "walk_in"].indexOf(row.source) === -1) fail_("23514", "Choose a valid source.");
      if (!(row.guest_count >= 1 && row.guest_count <= 5000)) fail_("23514", "Enter between 1 and 5,000 guests.");
      if (row.quoted_total !== null && row.quoted_total < 0) fail_("23514", "The quoted total cannot be negative.");
      if (row.deposit_required < 0) fail_("23514", "The required deposit cannot be negative.");
    },
    hooks: { beforeInsert: bookingsBeforeInsert_, beforeUpdate: bookingsBeforeUpdate_, afterInsert: bookingsAfterInsert_, afterUpdate: bookingsAfterUpdate_ },
  });

  define({
    name: "booking_events",
    columns: { id: "uuid!", booking_id: "uuid!", type: "text!", description: "text!", meta: "json!", created_by: "uuid", created_at: "ts!" },
    defaults: {
      meta: function () {
        return {};
      },
      created_at: NOW_,
    },
    refs: { booking_id: ["bookings", "cascade"], created_by: ["profiles", "setNull"] },
    read: STAFF_,
    insert: {
      allow: function (ctx, row) {
        return ctx.isStaff && row.type === "note";
      },
      columns: ["booking_id", "type", "description"],
    },
    check: function (row) {
      var types = ["created", "status", "updated", "payment", "refund", "payment_voided", "note", "converted"];
      if (types.indexOf(row.type) === -1) fail_("23514", "Unknown timeline entry type.");
      if (isBlank_(row.description) || row.description.length > 2000) fail_("23514", "Write a note of up to 2,000 characters.");
    },
    hooks: {
      beforeInsert: function (db, row) {
        if (db.ctx.user) row.created_by = db.ctx.user.id;
      },
    },
  });

  // ---- Sales and payments (written only by business functions) ---------------------
  define({
    name: "sales",
    columns: {
      id: "uuid!",
      reference: "text!",
      customer_id: "uuid",
      booking_id: "uuid",
      category: "text!",
      sale_date: "date!",
      subtotal: "num!",
      discount_type: "text!",
      discount_value: "num!",
      discount_amount: "num!",
      total: "num!",
      amount_paid: "num!",
      amount_refunded: "num!",
      payment_status: "text!",
      balance_due: "num!",
      notes: "text",
      voided_at: "ts",
      voided_by: "uuid",
      void_reason: "text",
      is_sample: "bool!",
      created_by: "uuid",
      created_at: "ts!",
      updated_at: "ts!",
    },
    defaults: {
      category: "restaurant",
      sale_date: TODAY_,
      subtotal: 0,
      discount_type: "none",
      discount_value: 0,
      discount_amount: 0,
      total: 0,
      amount_paid: 0,
      amount_refunded: 0,
      payment_status: "unpaid",
      balance_due: 0,
      is_sample: false,
      created_at: NOW_,
      updated_at: NOW_,
    },
    refs: {
      customer_id: ["customers", "restrict"],
      booking_id: ["bookings", "restrict"],
      voided_by: ["profiles", "setNull"],
      created_by: ["profiles", "setNull"],
    },
    unique: [["reference"]],
    timestamps: true,
    audit: true,
    auditIgnore: ["balance_due"],
    read: STAFF_,
    hooks: { beforeInsert: salesBeforeWrite_, beforeUpdate: salesBeforeWrite_ },
  });

  define({
    name: "sale_items",
    columns: {
      id: "uuid!",
      sale_id: "uuid!",
      product_id: "uuid",
      package_id: "uuid",
      description: "text!",
      quantity: "num!",
      unit_price: "num!",
      line_total: "num!",
      sort_order: "int!",
      created_at: "ts!",
    },
    defaults: { sort_order: 0, line_total: 0, created_at: NOW_ },
    refs: { sale_id: ["sales", "cascade"], product_id: ["products", "setNull"], package_id: ["event_packages", "setNull"] },
    audit: true,
    auditIgnore: ["line_total"],
    read: STAFF_,
    hooks: {
      beforeInsert: saleItemsBeforeWrite_,
      beforeUpdate: function (db, old, row) {
        saleItemsBeforeWrite_(db, row);
      },
      afterInsert: saleItemsAfterWrite_,
      afterUpdate: function (db, old, row) {
        saleItemsAfterWrite_(db, row);
      },
      afterDelete: saleItemsAfterWrite_,
    },
  });

  define({
    name: "payments",
    columns: {
      id: "uuid!",
      reference: "text!",
      sale_id: "uuid",
      booking_id: "uuid",
      kind: "text!",
      method: "text!",
      amount: "num!",
      reference_no: "text",
      paid_at: "ts!",
      payment_date: "date!",
      notes: "text",
      received_by: "uuid",
      voided_at: "ts",
      voided_by: "uuid",
      void_reason: "text",
      is_sample: "bool!",
      created_at: "ts!",
    },
    defaults: { kind: "payment", paid_at: NOW_, is_sample: false, created_at: NOW_ },
    refs: {
      sale_id: ["sales", "restrict"],
      booking_id: ["bookings", "restrict"],
      received_by: ["profiles", "setNull"],
      voided_by: ["profiles", "setNull"],
    },
    unique: [["reference"]],
    audit: true,
    auditIgnore: ["payment_date"],
    read: STAFF_,
    check: function (row) {
      if (row.reference_no && row.reference_no.length > 120) fail_("23514", "Keep the reference number under 120 characters.");
      if (row.voided_at && isBlank_(row.void_reason)) fail_("23514", "Give a reason for voiding this entry.");
    },
    hooks: { beforeInsert: paymentsBeforeInsert_, afterInsert: paymentsAfterInsert_, afterUpdate: paymentsAfterUpdate_ },
  });

  // ---- Expenses ------------------------------------------------------------------------
  var expenseColumns = ["expense_date", "category", "description", "payee", "amount", "payment_method", "reference_no", "receipt_path", "receipt_name", "notes"];
  define({
    name: "expenses",
    columns: {
      id: "uuid!",
      expense_date: "date!",
      category: "text!",
      description: "text!",
      payee: "text",
      amount: "num!",
      payment_method: "text!",
      reference_no: "text",
      receipt_path: "text",
      receipt_name: "text",
      notes: "text",
      is_sample: "bool!",
      created_by: "uuid",
      created_at: "ts!",
      updated_at: "ts!",
    },
    defaults: { expense_date: TODAY_, payment_method: "cash", is_sample: false, created_at: NOW_, updated_at: NOW_ },
    refs: { created_by: ["profiles", "setNull"] },
    timestamps: true,
    audit: true,
    read: ADMIN_,
    insert: { allow: ADMIN_, columns: expenseColumns },
    update: { allow: ADMIN_, columns: expenseColumns },
    remove: { allow: ADMIN_ },
    check: function (row) {
      if (EXPENSE_CATEGORIES_.indexOf(row.category) === -1) fail_("23514", "Choose an expense category.");
      if (isBlank_(row.description) || row.description.length > 300) fail_("23514", "Describe the expense (up to 300 characters).");
      if (!(row.amount > 0)) fail_("23514", "Enter an amount greater than zero.");
      if (PAYMENT_METHODS_.indexOf(row.payment_method) === -1) fail_("23514", "Choose a payment method.");
    },
    hooks: {
      beforeInsert: function (db, row) {
        if (db.ctx.user) row.created_by = db.ctx.user.id;
        row.amount = round2_(row.amount);
      },
      beforeUpdate: function (db, old, row) {
        row.amount = round2_(row.amount);
      },
    },
  });

  // ---- Notifications -----------------------------------------------------------------------
  define({
    name: "notifications",
    columns: {
      id: "uuid!",
      type: "text!",
      title: "text!",
      body: "text",
      link: "text",
      audience: "text!",
      read_at: "ts",
      read_by: "uuid",
      created_at: "ts!",
    },
    defaults: { audience: "staff", created_at: NOW_ },
    refs: { read_by: ["profiles", "setNull"] },
    check: function (row) {
      if (["booking_request", "payment", "system"].indexOf(row.type) === -1) fail_("23514", "Unknown notification type.");
      if (row.audience !== "staff" && row.audience !== "admin") fail_("23514", "Unknown notification audience.");
    },
    read: function (ctx, row) {
      return ctx.isAdmin || (row.audience === "staff" && ctx.isStaff);
    },
    update: {
      allow: function (ctx, row) {
        return ctx.isAdmin || (row.audience === "staff" && ctx.isStaff);
      },
      columns: ["read_at", "read_by"],
    },
  });

  // ---- Business settings and website content ---------------------------------------------------
  define({
    name: "business_settings",
    columns: {
      id: "int!",
      business_name: "text!",
      legal_name: "text!",
      logo_url: "text",
      address: "text",
      phone: "text",
      email: "text",
      facebook_url: "text",
      instagram_url: "text",
      map_url: "text",
      opening_hours: "json!",
      tin: "text",
      receipt_footer: "text",
      reservations_enabled: "bool!",
      reservation_notice: "text",
      sample_data_loaded: "bool!",
      updated_by: "uuid",
      updated_at: "ts!",
    },
    defaults: {
      business_name: "Bayfront Oasis",
      legal_name: "Bayfront-Oasis Events Place & Resto Bar",
      opening_hours: function () {
        return [];
      },
      reservations_enabled: true,
      sample_data_loaded: false,
      updated_at: NOW_,
    },
    refs: { updated_by: ["profiles", "setNull"] },
    timestamps: true,
    audit: true,
    read: ANYONE_,
    update: {
      allow: ADMIN_,
      columns: [
        "business_name",
        "legal_name",
        "logo_url",
        "address",
        "phone",
        "email",
        "facebook_url",
        "instagram_url",
        "map_url",
        "opening_hours",
        "tin",
        "receipt_footer",
        "reservations_enabled",
        "reservation_notice",
      ],
    },
    hooks: {
      beforeUpdate: function (db, old, row) {
        if (db.ctx.user) row.updated_by = db.ctx.user.id;
      },
    },
  });

  define({
    name: "site_content",
    key: "key",
    columns: { key: "text!", content: "json!", updated_by: "uuid", updated_at: "ts!" },
    defaults: {
      content: function () {
        return {};
      },
      updated_at: NOW_,
    },
    refs: { updated_by: ["profiles", "setNull"] },
    timestamps: true,
    audit: true,
    read: ANYONE_,
    insert: { allow: ADMIN_, columns: ["key", "content"] },
    update: { allow: ADMIN_, columns: ["key", "content"] },
    check: function (row) {
      if (!/^[a-z0-9_]+$/.test(row.key || "")) fail_("23514", "Content keys use lowercase letters, numbers and underscores.");
    },
    hooks: {
      beforeInsert: function (db, row) {
        if (db.ctx.user) row.updated_by = db.ctx.user.id;
      },
      beforeUpdate: function (db, old, row) {
        if (db.ctx.user) row.updated_by = db.ctx.user.id;
      },
    },
  });

  function publishedOrStaff(ctx, row) {
    return (row.is_published && !row.is_sample) || ctx.isStaff;
  }

  define({
    name: "gallery_images",
    columns: {
      id: "uuid!",
      image_url: "text!",
      caption: "text!",
      category: "text!",
      width: "int",
      height: "int",
      is_published: "bool!",
      is_sample: "bool!",
      sort_order: "int!",
      created_at: "ts!",
      updated_at: "ts!",
    },
    defaults: { caption: "", category: "venue", is_published: true, is_sample: false, sort_order: 0, created_at: NOW_, updated_at: NOW_ },
    timestamps: true,
    audit: true,
    read: publishedOrStaff,
    insert: { allow: ADMIN_, columns: "all" },
    update: { allow: ADMIN_, columns: "all" },
    remove: { allow: ADMIN_ },
    check: function (row) {
      if (["waterfront", "interiors", "dining", "events", "venue"].indexOf(row.category) === -1) fail_("23514", "Choose a gallery category.");
    },
  });

  define({
    name: "testimonials",
    columns: {
      id: "uuid!",
      author_name: "text!",
      author_detail: "text!",
      quote: "text!",
      is_published: "bool!",
      is_sample: "bool!",
      sort_order: "int!",
      created_at: "ts!",
      updated_at: "ts!",
    },
    defaults: { author_detail: "", is_published: true, is_sample: false, sort_order: 0, created_at: NOW_, updated_at: NOW_ },
    timestamps: true,
    audit: true,
    read: publishedOrStaff,
    insert: { allow: ADMIN_, columns: "all" },
    update: { allow: ADMIN_, columns: "all" },
    remove: { allow: ADMIN_ },
    check: function (row) {
      if (isBlank_(row.author_name) || row.author_name.length > 120) fail_("23514", "Enter the guest's name (up to 120 characters).");
      if (isBlank_(row.quote) || row.quote.length > 1200) fail_("23514", "Enter the guest's words (up to 1,200 characters).");
    },
  });

  define({
    name: "announcements",
    columns: {
      id: "uuid!",
      title: "text!",
      body: "text!",
      link_url: "text",
      link_label: "text",
      starts_on: "date",
      ends_on: "date",
      is_published: "bool!",
      created_at: "ts!",
      updated_at: "ts!",
    },
    defaults: { body: "", is_published: true, created_at: NOW_, updated_at: NOW_ },
    timestamps: true,
    audit: true,
    read: function (ctx, row) {
      if (ctx.isStaff) return true;
      var today = today_();
      return row.is_published && (!row.starts_on || row.starts_on <= today) && (!row.ends_on || row.ends_on >= today);
    },
    insert: { allow: ADMIN_, columns: "all" },
    update: { allow: ADMIN_, columns: "all" },
    remove: { allow: ADMIN_ },
    check: function (row) {
      if (isBlank_(row.title) || row.title.length > 160) fail_("23514", "Enter a title (up to 160 characters).");
      if (row.starts_on && row.ends_on && row.starts_on > row.ends_on) fail_("23514", "The end date must be on or after the start date.");
    },
  });

  // ---- Audit trail and stored files ------------------------------------------------------------
  define({
    name: "audit_logs",
    columns: {
      id: "int!",
      occurred_at: "ts!",
      actor_id: "uuid",
      actor_name: "text",
      action: "text!",
      table_name: "text!",
      record_id: "text!",
      record_label: "text",
      changed_fields: "json",
      old_data: "json",
      new_data: "json",
    },
    defaults: { occurred_at: NOW_ },
    read: ADMIN_,
  });

  define({
    name: "files",
    columns: {
      id: "uuid!",
      bucket: "text!",
      path: "text!",
      storage_id: "text!",
      content_type: "text",
      size: "int",
      public_url: "text",
      created_by: "uuid",
      created_at: "ts!",
    },
    internal: true,
    defaults: { created_at: NOW_ },
    unique: [["bucket", "path"]],
  });

  // ---- Read-only, computed on request -------------------------------------------------------------
  var views = {
    roles: {
      columns: { key: "text!", name: "text!", description: "text!" },
      read: STAFF_,
      rows: function () {
        return [
          { key: "admin", name: "Administrator", description: "Full business access: finances, staff, website, reports and settings." },
          { key: "staff", name: "Staff", description: "Reservations, sales transactions, customer records and restaurant operations." },
        ];
      },
    },
    customer_summaries: {
      columns: {
        id: "uuid!",
        full_name: "text!",
        phone: "text",
        email: "text",
        address: "text",
        notes: "text",
        is_sample: "bool!",
        created_at: "ts!",
        updated_at: "ts!",
        bookings_count: "int!",
        sales_count: "int!",
        total_spent: "num!",
        outstanding_balance: "num!",
        visits: "int!",
        is_returning: "bool!",
        last_interaction_at: "ts!",
        next_booking_date: "date",
      },
      read: STAFF_,
      rows: customerSummaries_,
    },
  };
  Object.keys(views).forEach(function (name) {
    var v = views[name];
    v.name = name;
    v.view = true;
    v.key = "id";
    v.hidden = [];
    v.refs = {};
    v.types = {};
    v.columnNames = Object.keys(v.columns);
    v.columnNames.forEach(function (col) {
      v.types[col] = v.columns[col].replace("!", "");
    });
    tables[name] = v;
  });

  return { tables: tables };
}

var EXPENSE_CATEGORIES_ = [
  "ingredients_supplies",
  "utilities",
  "payroll",
  "maintenance",
  "event_preparation",
  "equipment",
  "operational",
  "miscellaneous",
];
var PAYMENT_METHODS_ = ["cash", "gcash", "bank_transfer", "other"];
var SALE_CATEGORIES_ = ["restaurant", "event", "other"];

function checkGuestRange_(row) {
  if (row.min_guests !== null && row.min_guests !== undefined && !(row.min_guests > 0)) fail_("23514", "The minimum number of guests must be at least 1.");
  if (row.max_guests !== null && row.max_guests !== undefined && !(row.max_guests > 0)) fail_("23514", "The maximum number of guests must be at least 1.");
  if (row.min_guests && row.max_guests && row.min_guests > row.max_guests) fail_("23514", "The minimum number of guests cannot be more than the maximum.");
}

/** Tables in the order a fresh spreadsheet gets its tabs. */
function storedTableNames_() {
  var tables = schema_().tables;
  return Object.keys(tables).filter(function (name) {
    return !tables[name].view;
  });
}

// ===== 15_db.js ==============================================================

/**
 * Bayfront Oasis backend · the data layer
 *
 * One Db object serves one request. Tables are read from storage the first
 * time they are needed, changed in memory, and written back together when the
 * request succeeds (commit). If anything fails, nothing is written.
 *
 * Every write goes through insert / update / remove here, which apply column
 * types, defaults, required fields, unique values, links between tables, the
 * table's own rules (20_rules.js) and the audit trail. Permission checks for
 * requests from the website happen one level up, in 40_query.js.
 */

function Db(adapter, ctx) {
  this.adapter = adapter;
  this.ctx = ctx;
  this.state = {};
  this.counters = null;
  this.countersDirty = false;
  this.skipAudit = false;
}

// ---- Loading ----------------------------------------------------------------

Db.prototype.load_ = function (name) {
  var existing = this.state[name];
  if (existing) return existing;
  var def = table_(name);
  if (def.view) fail_("42809", name + " cannot be changed.");
  var rows = this.adapter.read(name, def);
  var entry = { def: def, rows: rows, byKey: {}, indexes: {}, uniques: {}, added: [], changed: [], changedSet: {}, removedAny: false, dirty: false };
  for (var i = 0; i < rows.length; i += 1) entry.byKey[String(rows[i][def.key])] = rows[i];
  this.state[name] = entry;
  return entry;
};

/** All rows of a table (or the computed rows of a view). Treat as read-only. */
Db.prototype.rows = function (name) {
  var def = table_(name);
  if (def.view) return def.rows(this);
  return this.load_(name).rows;
};

Db.prototype.get = function (name, key) {
  if (key === null || key === undefined) return null;
  return this.load_(name).byKey[String(key)] || null;
};

Db.prototype.index_ = function (entry, column) {
  var idx = entry.indexes[column];
  if (idx) return idx;
  idx = {};
  for (var i = 0; i < entry.rows.length; i += 1) {
    var k = String(entry.rows[i][column]);
    (idx[k] || (idx[k] = [])).push(entry.rows[i]);
  }
  entry.indexes[column] = idx;
  return idx;
};

/** Rows whose columns equal every value in `match`. */
Db.prototype.find = function (name, match) {
  var entry = this.load_(name);
  var columns = Object.keys(match);
  if (columns.length === 0) return entry.rows.slice();
  var candidates = this.index_(entry, columns[0])[String(match[columns[0]])] || [];
  return candidates.filter(function (row) {
    for (var i = 1; i < columns.length; i += 1) {
      if (row[columns[i]] !== match[columns[i]]) return false;
    }
    return true;
  });
};

Db.prototype.findOne = function (name, match) {
  var found = this.find(name, match);
  return found.length ? found[0] : null;
};

// ---- Index maintenance ----------------------------------------------------------

Db.prototype.indexAdd_ = function (entry, row) {
  var self = this;
  Object.keys(entry.indexes).forEach(function (col) {
    var k = String(row[col]);
    (entry.indexes[col][k] || (entry.indexes[col][k] = [])).push(row);
  });
  Object.keys(entry.uniques).forEach(function (cols) {
    entry.uniques[cols][self.uniqueValue_(row, cols.split(","))] = row;
  });
};

Db.prototype.indexRemove_ = function (entry, row, values) {
  var self = this;
  var source = values || row;
  Object.keys(entry.indexes).forEach(function (col) {
    var list = entry.indexes[col][String(source[col])];
    if (!list) return;
    var at = list.indexOf(row);
    if (at !== -1) list.splice(at, 1);
  });
  Object.keys(entry.uniques).forEach(function (cols) {
    var k = self.uniqueValue_(source, cols.split(","));
    if (entry.uniques[cols][k] === row) delete entry.uniques[cols][k];
  });
};

Db.prototype.uniqueValue_ = function (row, cols) {
  return cols
    .map(function (c) {
      var v = row[c];
      return v === null || v === undefined ? "\u0000" : typeof v === "string" ? v.toLowerCase() : String(v);
    })
    .join("\u0001");
};

Db.prototype.checkUnique_ = function (entry, row, self) {
  var that = this;
  entry.def.unique.forEach(function (cols) {
    var key = cols.join(",");
    if (cols.some(function (c) { return row[c] === null || row[c] === undefined; })) return;
    var map = entry.uniques[key];
    if (!map) {
      map = {};
      entry.rows.forEach(function (r) {
        map[that.uniqueValue_(r, cols)] = r;
      });
      entry.uniques[key] = map;
    }
    var hit = map[that.uniqueValue_(row, cols)];
    if (hit && hit !== self) {
      fail_("23505", "A record with the same " + cols.join(" and ").replace(/_/g, " ") + " already exists.", entry.def.name + "." + key);
    }
  });
};

// ---- Values -------------------------------------------------------------------------

function coerceValue_(type, value, column) {
  if (value === undefined || value === null) return null;
  switch (type) {
    case "uuid":
    case "text":
      if (typeof value === "object") fail_("22P02", 'The value for "' + column + '" must be text.');
      return String(value);
    case "int": {
      if (value === "") return null;
      var i = Number(value);
      if (!isFinite(i) || Math.floor(i) !== i) fail_("22P02", 'The value for "' + column + '" must be a whole number.');
      return i;
    }
    case "num": {
      if (value === "") return null;
      var n = Number(value);
      if (!isFinite(n)) fail_("22P02", 'The value for "' + column + '" must be a number.');
      return n;
    }
    case "bool":
      if (value === true || value === "true" || value === "TRUE") return true;
      if (value === false || value === "false" || value === "FALSE") return false;
      fail_("22P02", 'The value for "' + column + '" must be true or false.');
      break;
    case "date":
      if (value === "") return null;
      if (!isIsoDate_(String(value).slice(0, 10))) fail_("22007", 'The value for "' + column + '" must be a date.');
      return String(value).slice(0, 10);
    case "time":
      return normalizeTime_(value);
    case "ts":
      return normalizeTimestamp_(value);
    case "json":
      if (typeof value === "string") {
        try {
          return JSON.parse(value);
        } catch (e) {
          fail_("22P02", 'The value for "' + column + '" is not valid.');
        }
      }
      return clone_(value);
    default:
      return value;
  }
}

Db.prototype.coerceRow_ = function (def, values) {
  var out = {};
  Object.keys(values).forEach(function (col) {
    if (!Object.prototype.hasOwnProperty.call(def.types, col)) {
      fail_("PGRST204", 'Could not find the "' + col + '" column of "' + def.name + '".');
    }
    out[col] = coerceValue_(def.types[col], values[col], col);
  });
  return out;
};

Db.prototype.validateRow_ = function (def, row) {
  def.columnNames.forEach(function (col) {
    if (def.notNull[col] && (row[col] === null || row[col] === undefined)) {
      fail_("23502", 'A value is required for "' + col.replace(/_/g, " ") + '".', def.name + "." + col);
    }
  });
  if (def.check) def.check(row);
};

Db.prototype.checkRefs_ = function (def, row, old) {
  var self = this;
  Object.keys(def.refs).forEach(function (col) {
    var value = row[col];
    if (value === null || value === undefined) return;
    if (old && old[col] === value) return;
    if (!self.get(def.refs[col][0], value)) {
      fail_("23503", "The linked " + def.refs[col][0].replace(/_/g, " ").replace(/s$/, "") + " does not exist.", def.name + "." + col);
    }
  });
};

// ---- Writing ----------------------------------------------------------------------

Db.prototype.markChanged_ = function (entry, row) {
  entry.dirty = true;
  if (entry.added.indexOf(row) !== -1) return;
  var key = String(row[entry.def.key]);
  if (!entry.changedSet[key]) {
    entry.changedSet[key] = true;
    entry.changed.push(row);
  }
};

Db.prototype.insert = function (name, values) {
  var entry = this.load_(name);
  var def = entry.def;
  var row = {};
  def.columnNames.forEach(function (col) {
    row[col] = null;
  });
  Object.keys(def.defaults).forEach(function (col) {
    var d = def.defaults[col];
    row[col] = typeof d === "function" ? d() : d;
  });
  var given = this.coerceRow_(def, values);
  Object.keys(given).forEach(function (col) {
    if (given[col] !== null || !Object.prototype.hasOwnProperty.call(def.defaults, col)) row[col] = given[col];
  });
  if (def.key === "id" && def.types.id === "uuid" && !row.id) row.id = platform_().uuid();
  if (def.name === "audit_logs" && !row.id) row.id = this.nextCounter("audit_seq");

  if (def.hooks && def.hooks.beforeInsert) def.hooks.beforeInsert(this, row);
  this.validateRow_(def, row);
  if (entry.byKey[String(row[def.key])]) fail_("23505", "A record with this key already exists.", def.name);
  this.checkUnique_(entry, row, null);
  this.checkRefs_(def, row, null);

  entry.rows.push(row);
  entry.byKey[String(row[def.key])] = row;
  entry.added.push(row);
  entry.dirty = true;
  this.indexAdd_(entry, row);

  if (def.hooks && def.hooks.afterInsert) def.hooks.afterInsert(this, row);
  if (def.audit) this.audit_("insert", def, null, row);
  return row;
};

/** Changes `row` (a row object from this Db) and returns it. */
Db.prototype.update = function (name, row, patch) {
  var entry = this.load_(name);
  var def = entry.def;
  var current = entry.byKey[String(row[def.key])];
  if (!current) fail_("P0002", "That record no longer exists.");
  var old = clone_(current);
  var next = clone_(current);
  var given = this.coerceRow_(def, patch);
  Object.keys(given).forEach(function (col) {
    next[col] = given[col];
  });
  if (next[def.key] !== old[def.key]) fail_("42501", "A record's key cannot be changed.");

  if (def.hooks && def.hooks.beforeUpdate) def.hooks.beforeUpdate(this, old, next);
  var changed = def.columnNames.filter(function (col) {
    return JSON.stringify(next[col]) !== JSON.stringify(old[col]);
  });
  if (changed.length === 0) return current;
  if (def.timestamps && def.types.updated_at) next.updated_at = nowIso_();
  this.validateRow_(def, next);
  this.checkUnique_(entry, next, current);
  this.checkRefs_(def, next, old);

  this.indexRemove_(entry, current, old);
  def.columnNames.forEach(function (col) {
    current[col] = next[col];
  });
  this.indexAdd_(entry, current);
  this.markChanged_(entry, current);

  if (def.hooks && def.hooks.afterUpdate) def.hooks.afterUpdate(this, old, current);
  if (def.audit) this.audit_("update", def, old, current);
  return current;
};

/** Deletes a row, applying each linked table's on-delete rule first. */
Db.prototype.remove = function (name, row) {
  var entry = this.load_(name);
  var def = entry.def;
  var current = entry.byKey[String(row[def.key])];
  if (!current) return;
  var self = this;
  var tables = schema_().tables;
  Object.keys(tables).forEach(function (other) {
    var odef = tables[other];
    if (odef.view) return;
    Object.keys(odef.refs).forEach(function (col) {
      if (odef.refs[col][0] !== name) return;
      var children = self.find(other, (function () { var m = {}; m[col] = current[def.key]; return m; })());
      if (children.length === 0) return;
      var action = odef.refs[col][1];
      if (action === "restrict") {
        fail_(
          "23503",
          "This record cannot be deleted because " + plural_(children.length, other.replace(/_/g, " ").replace(/s$/, ""), other.replace(/_/g, " ")) + " still refer to it.",
          other + "." + col,
        );
      }
      children.slice().forEach(function (child) {
        if (action === "cascade") self.remove(other, child);
        else {
          var patch = {};
          patch[col] = null;
          self.update(other, child, patch);
        }
      });
    });
  });

  this.indexRemove_(entry, current, null);
  entry.rows.splice(entry.rows.indexOf(current), 1);
  delete entry.byKey[String(current[def.key])];
  var addedAt = entry.added.indexOf(current);
  if (addedAt !== -1) entry.added.splice(addedAt, 1);
  else entry.removedAny = true;
  var changedAt = entry.changed.indexOf(current);
  if (changedAt !== -1) entry.changed.splice(changedAt, 1);
  entry.dirty = true;

  if (def.hooks && def.hooks.afterDelete) def.hooks.afterDelete(this, current);
  if (def.audit) this.audit_("delete", def, current, null);
};

// ---- Counters (reference numbers that never repeat) -------------------------------------

Db.prototype.loadCounters_ = function () {
  if (!this.counters) this.counters = this.adapter.readCounters();
  return this.counters;
};

Db.prototype.counter = function (key) {
  return Number(this.loadCounters_()[key] || 0);
};

Db.prototype.setCounter = function (key, value) {
  this.loadCounters_()[key] = value;
  this.countersDirty = true;
};

Db.prototype.nextCounter = function (key) {
  var next = this.counter(key) + 1;
  if (key === "audit_seq" && next === 1) {
    // Continue after the highest id already stored.
    var highest = 0;
    this.load_("audit_logs").rows.forEach(function (r) {
      highest = Math.max(highest, Number(r.id) || 0);
    });
    next = highest + 1;
  }
  this.setCounter(key, next);
  return next;
};

// ---- Audit trail ---------------------------------------------------------------------------

var AUDIT_SKIP_ALWAYS_ = ["updated_at", "updated_by", "last_seen_at", "phone_digits", "balance_due", "line_total", "payment_date"];

Db.prototype.audit_ = function (action, def, oldRow, newRow) {
  if (this.skipAudit) return;
  var ignore = AUDIT_SKIP_ALWAYS_.concat(def.auditIgnore || [], def.hidden || []);
  var keep = def.columnNames.filter(function (c) {
    return (def.hidden || []).indexOf(c) === -1;
  });
  function pick(row, cols) {
    var out = {};
    cols.forEach(function (c) {
      out[c] = row[c];
    });
    return out;
  }
  var changed = null;
  var oldData = null;
  var newData = null;
  if (action === "update") {
    changed = keep.filter(function (c) {
      return ignore.indexOf(c) === -1 && JSON.stringify(oldRow[c]) !== JSON.stringify(newRow[c]);
    });
    if (changed.length === 0) return;
    changed.sort();
    oldData = pick(oldRow, changed);
    newData = pick(newRow, changed);
  } else if (action === "insert") {
    newData = pick(newRow, keep);
  } else {
    oldData = pick(oldRow, keep);
  }
  if (def.name === "site_content" && action === "update") {
    changed = ["content"];
    oldData = { content: oldRow.content };
    newData = { content: newRow.content };
  }
  var row = newRow || oldRow;
  var label = null;
  ["reference", "full_name", "name", "title", "business_name", "description", "author_name", "caption", "key"].some(function (c) {
    if (row[c] !== undefined && row[c] !== null && row[c] !== "") {
      label = String(row[c]);
      return true;
    }
    return false;
  });
  this.writeAudit({
    action: action,
    table_name: def.name,
    record_id: String(row[def.key]),
    record_label: label,
    changed_fields: changed,
    old_data: oldData,
    new_data: newData,
  });
};

/** Adds an entry to the audit trail on behalf of the signed-in staff member. */
Db.prototype.writeAudit = function (entry) {
  var user = this.ctx.user;
  var values = {
    actor_id: user ? user.id : null,
    actor_name: user ? user.full_name : null,
    action: entry.action,
    table_name: entry.table_name,
    record_id: entry.record_id,
    record_label: entry.record_label || null,
    changed_fields: entry.changed_fields || null,
    old_data: entry.old_data || null,
    new_data: entry.new_data || null,
  };
  var skip = this.skipAudit;
  this.skipAudit = true;
  try {
    this.insert("audit_logs", values);
  } finally {
    this.skipAudit = skip;
  }
};

// ---- Saving -----------------------------------------------------------------------------------

Db.prototype.isDirty = function () {
  var self = this;
  return (
    this.countersDirty ||
    Object.keys(this.state).some(function (name) {
      return self.state[name].dirty;
    })
  );
};

Db.prototype.commit = function () {
  var self = this;
  Object.keys(this.state).forEach(function (name) {
    var entry = self.state[name];
    if (!entry.dirty) return;
    self.adapter.write(name, entry.def, {
      rows: entry.rows,
      added: entry.added,
      changed: entry.changed,
      removedAny: entry.removedAny,
    });
    entry.added = [];
    entry.changed = [];
    entry.changedSet = {};
    entry.removedAny = false;
    entry.dirty = false;
  });
  if (this.countersDirty) {
    this.adapter.writeCounters(this.counters);
    this.countersDirty = false;
  }
  if (this.adapter.flush) this.adapter.flush();
};

/** A copy of the row without columns no caller may see (password hashes). */
function publicRow_(def, row) {
  var out = {};
  def.columnNames.forEach(function (col) {
    if (def.hidden.indexOf(col) === -1) out[col] = row[col] === undefined ? null : row[col];
  });
  return out;
}

// ===== 20_rules.js ===========================================================

/**
 * Bayfront Oasis backend · rules that run whenever a record changes
 *
 * These keep derived values correct no matter how a record is written:
 * reference numbers, sale totals and payment status, amounts paid, the
 * reservation timeline, and notifications. Each function receives the
 * request's database (db) and the row being written.
 */

// ---------------------------------------------------------------------------
// Reference numbers
// ---------------------------------------------------------------------------

/** TXN-261221-00042 / PMT-261221-00042: the date, then a running number that never repeats. */
function nextReference_(db, prefix, isoDate) {
  var counterKey = prefix === "TXN" ? "sale_ref_seq" : "payment_ref_seq";
  var table = prefix === "TXN" ? "sales" : "payments";
  db.refChecked_ = db.refChecked_ || {};
  var current = db.counter(counterKey);
  if (!db.refChecked_[counterKey]) {
    // Never reuse a number, even if the counter was lost or the sheet edited by hand.
    db.rows(table).forEach(function (row) {
      var m = /-(\d+)$/.exec(row.reference || "");
      if (m) current = Math.max(current, Number(m[1]));
    });
    db.refChecked_[counterKey] = true;
  }
  var next = current + 1;
  db.setCounter(counterKey, next);
  var n = String(next);
  while (n.length < 5) n = "0" + n;
  return prefix + "-" + (isoDate || today_()).replace(/-/g, "").slice(2) + "-" + n;
}

/** RSV-7K3M9Q: short, unambiguous and not sequential. */
function newBookingReference_(db) {
  var alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  for (var attempt = 0; attempt < 50; attempt += 1) {
    var hex = platform_().randomHex(6);
    var ref = "RSV-";
    for (var i = 0; i < 6; i += 1) ref += alphabet.charAt(parseInt(hex.substr(i * 2, 2), 16) % 32);
    if (!db.findOne("bookings", { reference: ref })) return ref;
  }
  fail_("55000", "Could not create a reservation reference. Please try again.");
}

// ---------------------------------------------------------------------------
// Staff profiles
// ---------------------------------------------------------------------------
function profilesBeforeUpdate_(db, old, row) {
  if (old.role === "admin" && old.is_active && (row.role !== "admin" || !row.is_active)) {
    var others = db.rows("profiles").filter(function (p) {
      return p.id !== old.id && p.role === "admin" && p.is_active;
    });
    if (others.length === 0) fail_("23514", "At least one active administrator is required.");
  }
  if (db.ctx.system) return;
  if (!db.ctx.isAdmin && (row.role !== old.role || row.is_active !== old.is_active || row.email !== old.email)) {
    fail_("42501", "Only an administrator can change roles or account access.");
  }
}

// ---------------------------------------------------------------------------
// Reservations
// ---------------------------------------------------------------------------
function bookingsBeforeInsert_(db, row) {
  row.reference = newBookingReference_(db);
  if (!row.created_by && db.ctx.user) row.created_by = db.ctx.user.id;
  row.amount_paid = 0;
  row.sale_id = null;
  row.contact_name = String(row.contact_name || "").trim();
  row.contact_phone = String(row.contact_phone || "").trim();
  row.contact_email = trimOrNull_(row.contact_email) ? String(row.contact_email).trim().toLowerCase() : null;
  row.start_time = normalizeTime_(row.start_time);
  row.end_time = normalizeTime_(row.end_time);
  if (row.reservation_type === "dining") {
    row.event_type_id = null;
    row.package_id = null;
  }
}

function bookingsBeforeUpdate_(db, old, row) {
  row.reference = old.reference;
  row.start_time = normalizeTime_(row.start_time);
  row.end_time = normalizeTime_(row.end_time);
  if (row.contact_email !== old.contact_email) {
    row.contact_email = trimOrNull_(row.contact_email) ? String(row.contact_email).trim().toLowerCase() : null;
  }
  if (row.status !== old.status) {
    if (old.sale_id && row.sale_id && (row.status === "pending" || row.status === "cancelled")) {
      fail_(
        "23514",
        "This reservation already has a sales transaction. Void the transaction before changing the reservation back to " + row.status + ".",
      );
    }
    if (row.status !== "cancelled") row.cancelled_reason = null;
  }
  if (row.reservation_type === "dining") {
    row.event_type_id = null;
    row.package_id = null;
  }
}

function addBookingEvent_(db, bookingId, type, description, meta, createdAt) {
  db.insert("booking_events", {
    booking_id: bookingId,
    type: type,
    description: description,
    meta: meta || {},
    created_by: db.ctx.user ? db.ctx.user.id : null,
    created_at: createdAt || nowIso_(),
  });
}

function bookingsAfterInsert_(db, row) {
  addBookingEvent_(
    db,
    row.id,
    "created",
    row.source === "website" ? "Reservation request received from the website" : "Reservation created",
    { status: row.status, source: row.source },
    row.created_at,
  );
  if (row.source === "website" && !row.is_sample) {
    db.insert("notifications", {
      type: "booking_request",
      title: "New reservation request",
      body: row.contact_name + " · " + formatDateShort_(row.event_date) + " · " + plural_(row.guest_count, "guest"),
      link: "/admin/reservations/" + row.id,
    });
  }
}

function bookingsAfterUpdate_(db, old, row) {
  if (row.status !== old.status) {
    var meta = { from: old.status, to: row.status };
    if (row.cancelled_reason) meta.reason = row.cancelled_reason;
    addBookingEvent_(db, row.id, "status", "Status changed from " + titleCase_(old.status) + " to " + titleCase_(row.status), meta);
  }
  var changes = [];
  if (row.event_date !== old.event_date) changes.push("date");
  if (row.start_time !== old.start_time || row.end_time !== old.end_time) changes.push("time");
  if (row.guest_count !== old.guest_count) changes.push("number of guests");
  if (row.reservation_type !== old.reservation_type || row.event_type_id !== old.event_type_id) changes.push("reservation type");
  if (row.package_id !== old.package_id) changes.push("package");
  if (row.quoted_total !== old.quoted_total) changes.push("quoted total");
  if (row.deposit_required !== old.deposit_required) changes.push("required deposit");
  if (row.contact_name !== old.contact_name || row.contact_phone !== old.contact_phone || row.contact_email !== old.contact_email) {
    changes.push("contact details");
  }
  if (changes.length > 0) {
    var details = {};
    if (row.event_date !== old.event_date) details.event_date = row.event_date;
    if (row.start_time !== old.start_time) details.start_time = row.start_time;
    if (row.guest_count !== old.guest_count) details.guest_count = row.guest_count;
    if (row.quoted_total !== old.quoted_total && row.quoted_total !== null) details.quoted_total = row.quoted_total;
    addBookingEvent_(db, row.id, "updated", "Updated " + changes.join(", "), details);
  }
}

// ---------------------------------------------------------------------------
// Sales: derived totals and payment status
// ---------------------------------------------------------------------------
function salesBeforeWrite_(db, oldOrRow, maybeRow) {
  var inserting = maybeRow === undefined;
  var row = inserting ? oldOrRow : maybeRow;
  var old = inserting ? null : oldOrRow;
  if (inserting) {
    row.reference = nextReference_(db, "TXN", row.sale_date);
    if (!row.created_by && db.ctx.user) row.created_by = db.ctx.user.id;
    row.subtotal = 0;
    row.amount_paid = 0;
    row.amount_refunded = 0;
  } else {
    row.reference = old.reference;
  }
  if (SALE_CATEGORIES_.indexOf(row.category) === -1) fail_("23514", "Choose a valid category.");
  if (["none", "amount", "percent"].indexOf(row.discount_type) === -1) fail_("23514", "Choose a valid discount type.");
  if (row.discount_type === "none") row.discount_value = 0;
  if (row.discount_value < 0) fail_("23514", "The discount cannot be negative.");
  if (row.discount_type === "percent" && row.discount_value > 100) fail_("23514", "A percentage discount cannot exceed 100%.");

  var subtotal = cents_(row.subtotal);
  var discount = 0;
  if (row.discount_type === "amount") discount = Math.min(cents_(row.discount_value), subtotal);
  if (row.discount_type === "percent") discount = cents_((subtotal * Number(row.discount_value)) / 100 / 100);
  var total = subtotal - discount;
  var paid = cents_(row.amount_paid);
  var refunded = cents_(row.amount_refunded);

  row.discount_amount = fromCents_(discount);
  row.total = fromCents_(total);
  if (refunded > 0 && refunded >= paid) row.payment_status = "refunded";
  else if (paid >= total) row.payment_status = "paid";
  else if (paid > 0) row.payment_status = "partial";
  else row.payment_status = "unpaid";
  row.balance_due = row.voided_at || row.payment_status === "refunded" ? 0 : fromCents_(Math.max(total - paid, 0));
  if (row.voided_at && isBlank_(row.void_reason)) fail_("23514", "Give a reason for voiding this transaction.");
  // One live transaction per reservation: this is what prevents double conversion.
  if (row.booking_id && !row.voided_at) {
    db.find("sales", { booking_id: row.booking_id }).forEach(function (other) {
      if (other.id !== row.id && !other.voided_at) {
        fail_("23505", "This reservation already has a sales transaction.", "sales_booking_unique");
      }
    });
  }
}

function saleItemsBeforeWrite_(db, row) {
  if (isBlank_(row.description) || String(row.description).trim().length > 300) fail_("23514", "Each item needs a description of up to 300 characters.");
  if (!(row.quantity > 0)) fail_("23514", "Each item needs a quantity greater than zero.");
  if (!(row.unit_price >= 0)) fail_("23514", "Each item needs a price of zero or more.");
  row.quantity = round2_(row.quantity);
  row.unit_price = round2_(row.unit_price);
  // Rounded to the centavo, half away from zero (625.495 → 625.50).
  row.line_total = fromCents_(Math.round(Math.abs(row.quantity * row.unit_price * 100) + 1e-7));
}

function saleItemsAfterWrite_(db, row) {
  recalcSaleSubtotal_(db, row.sale_id);
}

function recalcSaleSubtotal_(db, saleId) {
  var sale = db.get("sales", saleId);
  if (!sale) return;
  var subtotal = sumCents_(db.find("sale_items", { sale_id: saleId }), function (i) {
    return i.line_total;
  });
  if (cents_(sale.subtotal) !== subtotal) db.update("sales", sale, { subtotal: fromCents_(subtotal) });
}

// ---------------------------------------------------------------------------
// Payments: reference, roll-ups and timeline entries
// ---------------------------------------------------------------------------
var METHOD_WORDS_ = { cash: "cash", gcash: "GCash", bank_transfer: "bank transfer", other: "other method" };

function paymentsBeforeInsert_(db, row) {
  if (PAYMENT_METHODS_.indexOf(row.method) === -1) fail_("23514", "Choose a payment method.");
  if (row.kind !== "payment" && row.kind !== "refund") fail_("23514", "Unknown payment kind.");
  if (!(row.amount > 0)) fail_("23514", "Enter an amount greater than zero.");
  if (!row.sale_id && !row.booking_id) fail_("23514", "A payment must belong to a transaction or a reservation.");
  row.paid_at = normalizeTimestamp_(row.paid_at) || nowIso_();
  row.payment_date = manilaDate_(row.paid_at);
  row.reference = nextReference_(db, "PMT", row.payment_date);
  if (!row.received_by && db.ctx.user) row.received_by = db.ctx.user.id;
  if (row.sale_id && !row.booking_id) {
    var sale = db.get("sales", row.sale_id);
    if (sale) row.booking_id = sale.booking_id;
  }
  // Payments on sample records are sample records too.
  if (!row.is_sample) {
    var s = row.sale_id ? db.get("sales", row.sale_id) : null;
    var b = row.booking_id ? db.get("bookings", row.booking_id) : null;
    row.is_sample = Boolean((s && s.is_sample) || (b && b.is_sample));
  }
}

function recalcPaymentTotals_(db, saleId, bookingId) {
  if (saleId) {
    var sale = db.get("sales", saleId);
    if (sale) {
      var entries = db.find("payments", { sale_id: saleId }).filter(function (p) {
        return !p.voided_at;
      });
      var paid = sumCents_(entries, function (p) {
        return p.kind === "payment" ? p.amount : 0;
      });
      var refunded = sumCents_(entries, function (p) {
        return p.kind === "refund" ? p.amount : 0;
      });
      if (cents_(sale.amount_paid) !== paid || cents_(sale.amount_refunded) !== refunded) {
        db.update("sales", sale, { amount_paid: fromCents_(paid), amount_refunded: fromCents_(refunded) });
      }
    }
  }
  if (bookingId) {
    var booking = db.get("bookings", bookingId);
    if (booking) {
      var net = sumCents_(
        db.find("payments", { booking_id: bookingId }).filter(function (p) {
          return !p.voided_at;
        }),
        function (p) {
          return p.kind === "payment" ? p.amount : -p.amount;
        },
      );
      if (cents_(booking.amount_paid) !== net) db.update("bookings", booking, { amount_paid: fromCents_(net) });
    }
  }
}

function paymentsAfterInsert_(db, row) {
  recalcPaymentTotals_(db, row.sale_id, row.booking_id);
  if (row.booking_id) {
    var method = METHOD_WORDS_[row.method] || "other method";
    var meta = { payment_id: row.id, reference: row.reference, amount: row.amount, method: row.method };
    if (row.reference_no) meta.reference_no = row.reference_no;
    // The time received is entered to the minute. When it is the current minute (not backdated), use the
    // moment of recording, so the entry does not sort ahead of changes made earlier in that same minute.
    var at = row.paid_at;
    var now = nowIso_();
    if (at && at.slice(0, 16) === now.slice(0, 16) && at < now) at = now;
    addBookingEvent_(
      db,
      row.booking_id,
      row.kind === "refund" ? "refund" : "payment",
      row.kind === "refund" ? "Refund of " + peso_(row.amount) + " issued by " + method : "Payment of " + peso_(row.amount) + " received by " + method,
      meta,
      at,
    );
  }
}

function paymentsAfterUpdate_(db, old, row) {
  if (old.sale_id !== row.sale_id || old.booking_id !== row.booking_id) recalcPaymentTotals_(db, old.sale_id, old.booking_id);
  if (
    old.sale_id !== row.sale_id ||
    old.booking_id !== row.booking_id ||
    old.amount !== row.amount ||
    old.voided_at !== row.voided_at ||
    old.kind !== row.kind
  ) {
    recalcPaymentTotals_(db, row.sale_id, row.booking_id);
  }
  if (row.booking_id && row.voided_at && !old.voided_at) {
    addBookingEvent_(
      db,
      row.booking_id,
      "payment_voided",
      titleCase_(row.kind) + " of " + peso_(row.amount) + " (" + row.reference + ") was voided: " + row.void_reason,
      { payment_id: row.id, reference: row.reference, amount: row.amount },
    );
  }
}

// ===== 30_business.js ========================================================

/**
 * Bayfront Oasis backend · business functions
 *
 * Sales, line items and payments are written only through these functions, so
 * every peso is validated and recorded once. Each function has the same name
 * and parameters (p_…) the website already calls.
 *
 * RPC_[name] = { write: true when it changes data, run: function (db, args) }
 */

var RPC_ = {};

function requireStaff_(db, message) {
  if (!db.ctx.isStaff) fail_("42501", message || "You do not have access to this.");
}

function requireAdmin_(db, message) {
  if (!db.ctx.isAdmin) fail_("42501", message || "This information is available to administrators only.");
}

function textOrNull_(value) {
  return trimOrNull_(value);
}

function enumArg_(value, allowed, message) {
  if (allowed.indexOf(value) === -1) fail_("22023", message);
  return value;
}

function moneyArg_(value) {
  var n = requireAmount_(value, "Enter an amount greater than zero.");
  if (!(n > 0)) fail_("22023", "Enter an amount greater than zero.");
  if (hasMoreThanTwoDecimals_(n)) fail_("22023", "Amounts can have at most two decimal places.");
  return n;
}

// ---------------------------------------------------------------------------
// Calendar
// ---------------------------------------------------------------------------
RPC_.business_today = {
  run: function () {
    return today_();
  },
};

RPC_.setup_required = {
  run: function (db) {
    return db.rows("profiles").length === 0;
  },
};

// ---------------------------------------------------------------------------
// Sales
// ---------------------------------------------------------------------------
RPC_.save_sale = {
  write: true,
  run: function (db, a) {
    requireStaff_(db, "You do not have access to record sales.");
    var items = a.p_items;
    if (!Array.isArray(items) || items.length === 0) fail_("22023", "Add at least one item to the transaction.");
    if (items.length > 200) fail_("22023", "A transaction can have at most 200 items.");
    if (!a.p_sale_date || !isIsoDate_(String(a.p_sale_date))) fail_("22023", "Choose the transaction date.");
    if (a.p_sale_date > today_()) fail_("22023", "The transaction date cannot be in the future.");
    var discountType = enumArg_(a.p_discount_type || "none", ["none", "amount", "percent"], "Choose a valid discount type.");
    var discountValue = Number(a.p_discount_value || 0);
    if (!isFinite(discountValue) || discountValue < 0) fail_("22023", "The discount cannot be negative.");
    if (discountType === "percent" && discountValue > 100) fail_("22023", "A percentage discount cannot exceed 100%.");
    var category = enumArg_(a.p_category, SALE_CATEGORIES_, "Choose a valid category.");
    if (a.p_customer_id && !db.get("customers", a.p_customer_id)) fail_("23503", "The selected customer no longer exists.");

    var fields = {
      customer_id: a.p_customer_id || null,
      category: category,
      sale_date: a.p_sale_date,
      discount_type: discountType,
      discount_value: round2_(discountValue),
      notes: textOrNull_(a.p_notes),
    };
    var sale;
    if (!a.p_sale_id) {
      sale = db.insert("sales", fields);
    } else {
      sale = db.get("sales", a.p_sale_id);
      if (!sale) fail_("P0002", "Transaction not found.");
      if (sale.voided_at) fail_("23514", "A voided transaction cannot be edited.");
      sale = db.update("sales", sale, fields);
    }

    var keep = {};
    items.forEach(function (item, index) {
      var n = index + 1;
      var description = trimOrNull_(item && item.description);
      var quantity = Number(item && item.quantity);
      var unitPrice = Number(item && item.unit_price);
      if (!description) fail_("22023", "Item " + n + " needs a description.");
      if (item.quantity === null || item.quantity === undefined || !isFinite(quantity) || quantity <= 0) {
        fail_("22023", "Item " + n + " needs a quantity greater than zero.");
      }
      if (item.unit_price === null || item.unit_price === undefined || !isFinite(unitPrice) || unitPrice < 0) {
        fail_("22023", "Item " + n + " needs a price of zero or more.");
      }
      var values = {
        product_id: item.product_id || null,
        package_id: item.package_id || null,
        description: description,
        quantity: round2_(quantity),
        unit_price: round2_(unitPrice),
        sort_order: n,
      };
      var existing = item.id ? db.get("sale_items", item.id) : null;
      var row;
      if (existing && existing.sale_id === sale.id) row = db.update("sale_items", existing, values);
      else {
        values.sale_id = sale.id;
        row = db.insert("sale_items", values);
      }
      keep[row.id] = true;
    });
    db.find("sale_items", { sale_id: sale.id })
      .filter(function (i) {
        return !keep[i.id];
      })
      .forEach(function (i) {
        db.remove("sale_items", i);
      });

    sale = db.get("sales", sale.id);
    if (cents_(sale.total) < cents_(sale.amount_paid)) {
      fail_(
        "23514",
        "The total (" + peso_(sale.total) + ") cannot be less than the amount already paid (" + peso_(sale.amount_paid) + "). Record a refund instead of removing paid items.",
      );
    }
    return sale.id;
  },
};

// ---------------------------------------------------------------------------
// Payments and refunds
// ---------------------------------------------------------------------------
RPC_.record_payment = {
  write: true,
  run: function (db, a) {
    requireStaff_(db, "You do not have access to record payments.");
    var amount = moneyArg_(a.p_amount);
    var method = enumArg_(a.p_method, PAYMENT_METHODS_, "Choose a payment method.");
    var paidAt = a.p_paid_at ? normalizeTimestamp_(a.p_paid_at) : nowIso_();
    if (Date.parse(paidAt) > nowMs_() + 5 * 60 * 1000) fail_("22023", "The payment date cannot be in the future.");
    var values = {
      kind: "payment",
      method: method,
      amount: amount,
      reference_no: textOrNull_(a.p_reference_no),
      paid_at: paidAt,
      notes: textOrNull_(a.p_notes),
    };
    var balance;
    if (a.p_sale_id) {
      var sale = db.get("sales", a.p_sale_id);
      if (!sale) fail_("P0002", "Transaction not found.");
      if (sale.voided_at) fail_("23514", "This transaction has been voided.");
      balance = Math.max(cents_(sale.total) - cents_(sale.amount_paid), 0);
      if (cents_(amount) > balance) fail_("23514", "The amount exceeds the balance due of " + peso_(fromCents_(balance)) + ".");
      values.sale_id = sale.id;
      values.booking_id = sale.booking_id;
    } else if (a.p_booking_id) {
      var booking = db.get("bookings", a.p_booking_id);
      if (!booking) fail_("P0002", "Reservation not found.");
      if (booking.sale_id) fail_("23514", "This reservation has a sales transaction. Record the payment on the transaction instead.");
      if (booking.status === "cancelled") fail_("23514", "Payments cannot be recorded on a cancelled reservation.");
      if (booking.quoted_total !== null) {
        balance = Math.max(cents_(booking.quoted_total) - cents_(booking.amount_paid), 0);
        if (cents_(amount) > balance) fail_("23514", "The amount exceeds the remaining balance of " + peso_(fromCents_(balance)) + ".");
      }
      values.booking_id = booking.id;
    } else {
      fail_("22023", "Choose a transaction or reservation for this payment.");
    }
    return db.insert("payments", values).id;
  },
};

RPC_.record_refund = {
  write: true,
  run: function (db, a) {
    requireAdmin_(db, "Only an administrator can issue refunds.");
    var amount = moneyArg_(a.p_amount);
    var method = enumArg_(a.p_method, PAYMENT_METHODS_, "Choose a payment method.");
    var reason = trimOrNull_(a.p_reason);
    if (!reason) fail_("22023", "Give a reason for the refund.");
    var values = { kind: "refund", method: method, amount: amount, reference_no: textOrNull_(a.p_reference_no), notes: reason };
    if (a.p_sale_id) {
      var sale = db.get("sales", a.p_sale_id);
      if (!sale) fail_("P0002", "Transaction not found.");
      var refundable = cents_(sale.amount_paid) - cents_(sale.amount_refunded);
      if (cents_(amount) > refundable) {
        fail_("23514", "Only " + peso_(fromCents_(Math.max(refundable, 0))) + " has been collected and not yet refunded on this transaction.");
      }
      values.sale_id = sale.id;
      values.booking_id = sale.booking_id;
    } else if (a.p_booking_id) {
      var booking = db.get("bookings", a.p_booking_id);
      if (!booking) fail_("P0002", "Reservation not found.");
      if (booking.sale_id) fail_("23514", "This reservation has a sales transaction. Issue the refund on the transaction instead.");
      if (cents_(amount) > cents_(booking.amount_paid)) {
        fail_("23514", "Only " + peso_(Math.max(booking.amount_paid, 0)) + " has been collected and not yet refunded on this reservation.");
      }
      values.booking_id = booking.id;
    } else {
      fail_("22023", "Choose a transaction or reservation for this refund.");
    }
    return db.insert("payments", values).id;
  },
};

/** Corrects a mistaken entry. The row is kept and marked void so the history stays complete. */
RPC_.void_payment = {
  write: true,
  run: function (db, a) {
    requireAdmin_(db, "Only an administrator can void a payment.");
    var reason = trimOrNull_(a.p_reason);
    if (!reason) fail_("22023", "Give a reason for voiding this entry.");
    var payment = db.get("payments", a.p_payment_id);
    if (!payment) fail_("P0002", "Payment not found.");
    if (payment.voided_at) fail_("23514", "This entry has already been voided.");
    if (payment.kind === "payment") {
      var related = db.rows("payments").filter(function (p) {
        if (p.voided_at) return false;
        if (payment.sale_id) return p.sale_id === payment.sale_id;
        return p.booking_id === payment.booking_id && !p.sale_id;
      });
      var paid = sumCents_(related, function (p) {
        return p.kind === "payment" ? p.amount : 0;
      });
      var refunded = sumCents_(related, function (p) {
        return p.kind === "refund" ? p.amount : 0;
      });
      if (paid - cents_(payment.amount) < refunded) {
        fail_("23514", "This payment has already been refunded in part or in full. Void the refund first.");
      }
    }
    db.update("payments", payment, { voided_at: nowIso_(), voided_by: db.ctx.user.id, void_reason: reason });
    return null;
  },
};

RPC_.void_sale = {
  write: true,
  run: function (db, a) {
    requireAdmin_(db, "Only an administrator can void a transaction.");
    var reason = trimOrNull_(a.p_reason);
    if (!reason) fail_("22023", "Give a reason for voiding this transaction.");
    var sale = db.get("sales", a.p_sale_id);
    if (!sale) fail_("P0002", "Transaction not found.");
    if (sale.voided_at) fail_("23514", "This transaction has already been voided.");
    var held = cents_(sale.amount_paid) - cents_(sale.amount_refunded);
    if (held > 0) {
      fail_("23514", "This transaction still holds " + peso_(fromCents_(held)) + " in payments. Refund or void them before voiding the transaction.");
    }
    db.update("sales", sale, { voided_at: nowIso_(), voided_by: db.ctx.user.id, void_reason: reason });
    if (sale.booking_id) {
      var booking = db.get("bookings", sale.booking_id);
      if (booking && booking.sale_id === sale.id) db.update("bookings", booking, { sale_id: null });
      addBookingEvent_(db, sale.booking_id, "updated", "Sales transaction " + sale.reference + " was voided: " + reason, {
        sale_id: sale.id,
        reference: sale.reference,
      });
    }
    return null;
  },
};

// ---------------------------------------------------------------------------
// Converting a confirmed reservation into a sales transaction. Deposits already
// received are attached to the new sale, never copied, so no peso counts twice.
// ---------------------------------------------------------------------------
RPC_.convert_booking_to_sale = {
  write: true,
  run: function (db, a) {
    requireAdmin_(db, "Only an administrator can convert a reservation into a sales transaction.");
    var booking = db.get("bookings", a.p_booking_id);
    if (!booking) fail_("P0002", "Reservation not found.");
    if (booking.sale_id) fail_("23505", "This reservation has already been converted into a sales transaction.");
    if (booking.status !== "confirmed" && booking.status !== "completed") {
      fail_("23514", "Only confirmed or completed reservations can be converted.");
    }
    var pkg = booking.package_id ? db.get("event_packages", booking.package_id) : null;
    var eventType = booking.event_type_id ? db.get("event_types", booking.event_type_id) : null;
    var eventName = eventType ? eventType.name : null;
    var label = pkg
      ? pkg.name + (eventName ? " · " + eventName : "")
      : eventName || (booking.reservation_type === "dining" ? "Dining reservation" : "Event reservation");
    label += " (" + booking.reference + ")";

    var qty = 1;
    var price = null;
    if (booking.quoted_total !== null) price = booking.quoted_total;
    else if (pkg && pkg.price !== null) {
      price = pkg.price;
      if (pkg.price_basis === "per_guest") qty = booking.guest_count;
    }

    var today = today_();
    var sale = db.insert("sales", {
      customer_id: booking.customer_id,
      booking_id: booking.id,
      category: booking.reservation_type === "event" ? "event" : "restaurant",
      sale_date: booking.event_date < today ? booking.event_date : today,
      notes: "Converted from reservation " + booking.reference,
      is_sample: booking.is_sample,
    });
    if (price !== null) {
      db.insert("sale_items", {
        sale_id: sale.id,
        package_id: pkg ? pkg.id : null,
        description: label,
        quantity: qty,
        unit_price: price,
        sort_order: 1,
      });
    }
    db.find("payments", { booking_id: booking.id })
      .filter(function (p) {
        return !p.sale_id;
      })
      .forEach(function (p) {
        db.update("payments", p, { sale_id: sale.id });
      });
    db.update("bookings", db.get("bookings", booking.id), { sale_id: sale.id });
    addBookingEvent_(db, booking.id, "converted", "Converted into sales transaction " + sale.reference, {
      sale_id: sale.id,
      reference: sale.reference,
    });
    return sale.id;
  },
};

// ---------------------------------------------------------------------------
// Public website: reservation requests and status lookup
// ---------------------------------------------------------------------------
function lastDigits_(value, n) {
  var d = digitsOnly_(value);
  return d.slice(Math.max(d.length - n, 0));
}

RPC_.create_booking_request = {
  write: true,
  run: function (db, a) {
    var settings = db.get("business_settings", 1);
    if (settings && settings.reservations_enabled === false) {
      fail_("23514", "Online reservations are not being accepted at the moment. Please contact us directly.");
    }
    var name = String(a.p_full_name || "").trim();
    var phone = String(a.p_phone || "").trim();
    var email = String(a.p_email || "").trim().toLowerCase();
    var digits = digitsOnly_(a.p_phone);
    var requests = trimOrNull_(a.p_special_requests);
    var today = today_();
    if (name.length < 2 || name.length > 160) fail_("22023", "Please enter your full name.");
    if (digits.length < 7 || digits.length > 15 || phone.length > 40) fail_("22023", "Please enter a valid contact number.");
    if (!EMAIL_PATTERN_.test(email) || email.length > 254) fail_("22023", "Please enter a valid email address.");
    var type = a.p_reservation_type;
    if (type !== "dining" && type !== "event") fail_("22023", "Please choose a reservation type.");
    var date = a.p_event_date ? String(a.p_event_date) : "";
    if (!isIsoDate_(date) || date < today) fail_("22023", "Please choose a date from today onwards.");
    if (date > addDays_(today, 730)) fail_("22023", "Please choose a date within the next two years.");
    if (isBlank_(a.p_start_time)) fail_("22023", "Please choose a preferred time.");
    var startTime = normalizeTime_(a.p_start_time);
    var guests = Number(a.p_guest_count);
    if (!isFinite(guests) || Math.floor(guests) !== guests || guests < 1 || guests > 2000) fail_("22023", "Please enter the number of guests.");
    if (requests && requests.length > 2000) fail_("22023", "Please keep additional requests under 2,000 characters.");

    var eventTypeId = a.p_event_type_id || null;
    var packageId = a.p_package_id || null;
    if (type === "dining") {
      eventTypeId = null;
      packageId = null;
    } else {
      if (eventTypeId) {
        var et = db.get("event_types", eventTypeId);
        if (!et || !et.is_published) fail_("22023", "That event type is not available.");
      }
      if (packageId) {
        var pkg = db.get("event_packages", packageId);
        var pkgType = pkg ? db.get("event_types", pkg.event_type_id) : null;
        if (!pkg || !pkg.is_active || pkg.is_sample || !pkgType || !pkgType.is_published) fail_("22023", "That package is not available.");
        eventTypeId = pkg.event_type_id;
      }
    }

    // A light guard against repeated submissions from the same contact.
    var since = nowMs_() - 24 * 60 * 60 * 1000;
    var recent = db.find("bookings", { source: "website" }).filter(function (b) {
      return (
        Date.parse(b.created_at) > since &&
        (String(b.contact_email || "").toLowerCase() === email || lastDigits_(b.contact_phone, 10) === lastDigits_(digits, 10))
      );
    });
    if (recent.length >= 5) {
      fail_("23514", "We have already received several requests from you today. Please contact us directly so we can help.");
    }

    var matches = db.rows("customers").filter(function (c) {
      if (c.is_sample) return false;
      return String(c.email || "").toLowerCase() === email || (digits.length >= 10 && lastDigits_(c.phone_digits, 10) === lastDigits_(digits, 10));
    });
    matches.sort(function (x, y) {
      var ex = String(x.email || "").toLowerCase() === email ? 0 : 1;
      var ey = String(y.email || "").toLowerCase() === email ? 0 : 1;
      if (ex !== ey) return ex - ey;
      return x.created_at < y.created_at ? -1 : x.created_at > y.created_at ? 1 : 0;
    });
    var customerId = matches.length ? matches[0].id : db.insert("customers", { full_name: name, phone: phone, email: email }).id;

    var booking = db.insert("bookings", {
      customer_id: customerId,
      contact_name: name,
      contact_phone: phone,
      contact_email: email,
      reservation_type: type,
      event_type_id: eventTypeId,
      package_id: packageId,
      event_date: date,
      start_time: startTime,
      guest_count: guests,
      status: "pending",
      special_requests: requests,
      source: "website",
    });
    return {
      reference: booking.reference,
      status: booking.status,
      reservation_type: booking.reservation_type,
      event_date: booking.event_date,
      start_time: booking.start_time,
      guest_count: booking.guest_count,
      contact_name: booking.contact_name,
      contact_email: booking.contact_email,
    };
  },
};

/** Guests look up a reservation with its reference plus the email or phone they booked with. */
RPC_.get_booking_status = {
  run: function (db, a) {
    var ref = String(a.p_reference || "").trim().toUpperCase();
    var contact = String(a.p_contact || "").trim().toLowerCase();
    var digits = digitsOnly_(a.p_contact);
    if (!ref || !contact) return null;
    if (ref.indexOf("RSV-") !== 0) ref = "RSV-" + ref;
    var booking = db.find("bookings", { reference: ref }).filter(function (b) {
      if (b.is_sample) return false;
      return (
        String(b.contact_email || "").toLowerCase() === contact ||
        (digits.length >= 7 && lastDigits_(b.contact_phone, 10) === lastDigits_(digits, 10))
      );
    })[0];
    if (!booking) return null;

    var total;
    var paid;
    if (booking.sale_id) {
      var sale = db.get("sales", booking.sale_id);
      total = sale.total;
      paid = fromCents_(cents_(sale.amount_paid) - cents_(sale.amount_refunded));
    } else {
      total = booking.quoted_total;
      paid = booking.amount_paid;
    }
    var eventType = booking.event_type_id ? db.get("event_types", booking.event_type_id) : null;
    var pkg = booking.package_id ? db.get("event_packages", booking.package_id) : null;
    var timeline = db
      .find("booking_events", { booking_id: booking.id })
      .filter(function (e) {
        return ["created", "status", "payment", "refund"].indexOf(e.type) !== -1;
      })
      .sort(function (x, y) {
        return x.created_at < y.created_at ? -1 : x.created_at > y.created_at ? 1 : 0;
      })
      .map(function (e) {
        return { type: e.type, description: e.description, at: e.created_at };
      });
    return {
      reference: booking.reference,
      status: booking.status,
      reservation_type: booking.reservation_type,
      event_name: eventType ? eventType.name : null,
      package_name: pkg ? pkg.name : null,
      event_date: booking.event_date,
      start_time: booking.start_time,
      guest_count: booking.guest_count,
      contact_name: booking.contact_name,
      special_requests: booking.special_requests,
      created_at: booking.created_at,
      quoted_total: total,
      deposit_required: booking.deposit_required,
      amount_paid: paid,
      balance: total !== null && total !== undefined ? fromCents_(Math.max(cents_(total) - cents_(paid), 0)) : null,
      timeline: timeline,
    };
  },
};

// ===== 35_reports.js =========================================================

/**
 * Bayfront Oasis backend · reports
 *
 * Every figure on the dashboard and in the reports is computed here from the
 * recorded sales, payments and expenses. Definitions used throughout:
 *
 *   Gross revenue   Sum of sale totals (after discounts) dated in the period, excluding voided sales.
 *   Collected       Payments actually received in the period, including deposits on reservations.
 *   Refunds         Money returned to customers in the period.
 *   Outstanding     Unpaid balance on the sales dated in the period.
 *   Expenses        Recorded expenses dated in the period.
 *   Net profit      Gross revenue − refunds − expenses. An estimate, not an accounting statement.
 *
 * Sums are taken in whole centavos so the totals always reconcile.
 */

function inRange_(date, from, to) {
  return (!from || date >= from) && (!to || date <= to);
}

function liveSales_(db) {
  return db.rows("sales").filter(function (s) {
    return !s.voided_at;
  });
}

function livePayments_(db) {
  return db.rows("payments").filter(function (p) {
    return !p.voided_at;
  });
}

function finSummary_(db, from, to) {
  var sales = liveSales_(db).filter(function (s) {
    return inRange_(s.sale_date, from, to);
  });
  var payments = livePayments_(db).filter(function (p) {
    return inRange_(p.payment_date, from, to);
  });
  var expenses = db.rows("expenses").filter(function (e) {
    return inRange_(e.expense_date, from, to);
  });
  function byCategory(cat) {
    return sumCents_(sales, function (s) {
      return s.category === cat ? s.total : 0;
    });
  }
  var gross = sumCents_(sales, function (s) {
    return s.total;
  });
  var refunds = sumCents_(payments, function (p) {
    return p.kind === "refund" ? p.amount : 0;
  });
  var expenseTotal = sumCents_(expenses, function (e) {
    return e.amount;
  });
  return {
    gross_revenue: fromCents_(gross),
    restaurant_revenue: fromCents_(byCategory("restaurant")),
    event_revenue: fromCents_(byCategory("event")),
    other_revenue: fromCents_(byCategory("other")),
    discounts: fromCents_(
      sumCents_(sales, function (s) {
        return s.discount_amount;
      }),
    ),
    transactions: sales.length,
    open_transactions: sales.filter(function (s) {
      return cents_(s.balance_due) > 0;
    }).length,
    outstanding: fromCents_(
      sumCents_(sales, function (s) {
        return s.balance_due;
      }),
    ),
    collected: fromCents_(
      sumCents_(payments, function (p) {
        return p.kind === "payment" ? p.amount : 0;
      }),
    ),
    refunds: fromCents_(refunds),
    payment_count: payments.filter(function (p) {
      return p.kind === "payment";
    }).length,
    expenses: fromCents_(expenseTotal),
    expense_count: expenses.length,
    net_profit: fromCents_(gross - refunds - expenseTotal),
  };
}

function optionalDate_(value, label) {
  if (value === null || value === undefined || value === "") return null;
  if (!isIsoDate_(String(value))) fail_("22023", "Choose a valid " + label + ".");
  return String(value);
}

RPC_.report_summary = {
  run: function (db, a) {
    requireAdmin_(db);
    var from = optionalDate_(a.p_from, "start date");
    var to = optionalDate_(a.p_to, "end date");
    var prevFrom = optionalDate_(a.p_prev_from, "comparison start date");
    var prevTo = optionalDate_(a.p_prev_to, "comparison end date");
    if (from && to && from > to) fail_("22023", "The start date must be on or before the end date.");
    return {
      from: from,
      to: to,
      current: finSummary_(db, from, to),
      previous: prevFrom && prevTo ? finSummary_(db, prevFrom, prevTo) : null,
      previous_from: prevFrom,
      previous_to: prevTo,
    };
  },
};

/** Executive overview. Each period is compared with the same number of days in the period before it. */
RPC_.dashboard_overview = {
  run: function (db) {
    requireAdmin_(db);
    var today = today_();
    var week = truncDate_(today, "week");
    var month = truncDate_(today, "month");
    var year = truncDate_(today, "year");
    var prevMonthFrom = addMonths_(month, -1);
    var prevMonthTo = addMonths_(today, -1) < addDays_(month, -1) ? addMonths_(today, -1) : addDays_(month, -1);
    var prevYearFrom = addMonths_(year, -12);
    var prevYearTo = addMonths_(today, -12);
    function period(from, to, prevFrom, prevTo) {
      return {
        from: from,
        to: to,
        previous_from: prevFrom,
        previous_to: prevTo,
        current: finSummary_(db, from, to),
        previous: finSummary_(db, prevFrom, prevTo),
      };
    }
    var bookings = db.rows("bookings");
    var sales = db.rows("sales");
    var live = liveSales_(db);
    var held = bookings.filter(function (b) {
      return !b.sale_id && cents_(b.amount_paid) > 0;
    });
    var firstSale = null;
    live.forEach(function (s) {
      if (!firstSale || s.sale_date < firstSale) firstSale = s.sale_date;
    });
    return {
      as_of: today,
      generated_at: nowIso_(),
      today: period(today, today, addDays_(today, -1), addDays_(today, -1)),
      week: period(week, today, addDays_(week, -7), addDays_(today, -7)),
      month: period(month, today, prevMonthFrom, prevMonthTo),
      year: period(year, today, prevYearFrom, prevYearTo),
      all_time: { current: finSummary_(db, null, null) },
      bookings: {
        confirmed_upcoming: bookings.filter(function (b) {
          return b.status === "confirmed" && b.event_date >= today;
        }).length,
        pending: bookings.filter(function (b) {
          return b.status === "pending";
        }).length,
        pending_overdue: bookings.filter(function (b) {
          return b.status === "pending" && b.event_date < today;
        }).length,
        today: bookings.filter(function (b) {
          return b.event_date === today && (b.status === "pending" || b.status === "confirmed");
        }).length,
      },
      receivables: {
        total: fromCents_(
          sumCents_(live, function (s) {
            return s.balance_due;
          }),
        ),
        count: live.filter(function (s) {
          return cents_(s.balance_due) > 0;
        }).length,
      },
      deposits_held: {
        total: fromCents_(
          sumCents_(held, function (b) {
            return b.amount_paid;
          }),
        ),
        count: held.length,
      },
      record_counts: {
        sales: sales.length,
        payments: db.rows("payments").length,
        expenses: db.rows("expenses").length,
        bookings: bookings.length,
        first_sale_date: firstSale,
      },
    };
  },
};

/**
 * Revenue, collections and expenses over time. p_bucket: day | week | month | year.
 * With p_category set, expenses are omitted and collections count only payments on sales of that category.
 */
RPC_.report_revenue_series = {
  run: function (db, a) {
    requireAdmin_(db);
    var bucket = a.p_bucket || "day";
    if (["day", "week", "month", "year"].indexOf(bucket) === -1) fail_("22023", 'Unknown grouping "' + bucket + '".');
    var from = optionalDate_(a.p_from, "start date");
    var to = optionalDate_(a.p_to, "end date");
    if (!from || !to || from > to) fail_("22023", "Choose a valid date range.");
    var span = diffDays_(from, to);
    if (span > 3660) fail_("22023", "Choose a range of ten years or less.");
    if (bucket === "day" && span > 800) fail_("22023", "Daily figures are limited to about two years. Group by week or month for longer ranges.");
    var category = a.p_category || null;
    if (category) enumArg_(category, SALE_CATEGORIES_, "Choose a valid category.");

    var rows = [];
    var index = {};
    for (var d = truncDate_(from, bucket); d <= truncDate_(to, bucket); d = nextBucket_(d, bucket)) {
      index[d] = rows.length;
      rows.push({ bucket: d, revenue: 0, restaurant: 0, event: 0, other: 0, transactions: 0, collected: 0, refunds: 0, expenses: 0 });
    }
    // Accumulate in centavos, convert at the end.
    liveSales_(db).forEach(function (s) {
      if (!inRange_(s.sale_date, from, to) || (category && s.category !== category)) return;
      var r = rows[index[truncDate_(s.sale_date, bucket)]];
      var c = cents_(s.total);
      r.revenue += c;
      r[s.category] += c;
      r.transactions += 1;
    });
    livePayments_(db).forEach(function (p) {
      if (!inRange_(p.payment_date, from, to)) return;
      if (category) {
        var sale = p.sale_id ? db.get("sales", p.sale_id) : null;
        if (!sale || sale.category !== category) return;
      }
      var r = rows[index[truncDate_(p.payment_date, bucket)]];
      if (p.kind === "payment") r.collected += cents_(p.amount);
      else r.refunds += cents_(p.amount);
    });
    if (!category) {
      db.rows("expenses").forEach(function (e) {
        if (!inRange_(e.expense_date, from, to)) return;
        rows[index[truncDate_(e.expense_date, bucket)]].expenses += cents_(e.amount);
      });
    }
    return rows.map(function (r) {
      return {
        bucket: r.bucket,
        revenue: fromCents_(r.revenue),
        restaurant: fromCents_(r.restaurant),
        event: fromCents_(r.event),
        other: fromCents_(r.other),
        transactions: r.transactions,
        collected: fromCents_(r.collected),
        refunds: fromCents_(r.refunds),
        expenses: fromCents_(r.expenses),
      };
    });
  },
};

RPC_.report_payment_methods = {
  run: function (db, a) {
    requireAdmin_(db);
    var from = optionalDate_(a.p_from, "start date");
    var to = optionalDate_(a.p_to, "end date");
    var payments = livePayments_(db).filter(function (p) {
      return inRange_(p.payment_date, from, to);
    });
    return PAYMENT_METHODS_.map(function (method) {
      var mine = payments.filter(function (p) {
        return p.method === method;
      });
      return {
        method: method,
        collected: fromCents_(
          sumCents_(mine, function (p) {
            return p.kind === "payment" ? p.amount : 0;
          }),
        ),
        refunds: fromCents_(
          sumCents_(mine, function (p) {
            return p.kind === "refund" ? p.amount : 0;
          }),
        ),
        payment_count: mine.filter(function (p) {
          return p.kind === "payment";
        }).length,
      };
    });
  },
};

function liveItemsInRange_(db, from, to) {
  var sales = {};
  liveSales_(db).forEach(function (s) {
    if (inRange_(s.sale_date, from, to)) sales[s.id] = s;
  });
  return db.rows("sale_items").filter(function (i) {
    return Boolean(sales[i.sale_id]);
  });
}

function compareText_(x, y) {
  return x < y ? -1 : x > y ? 1 : 0;
}

/** Best-selling menu items. Revenue is the line total before any transaction-level discount. */
RPC_.report_top_products = {
  run: function (db, a) {
    requireAdmin_(db);
    var from = optionalDate_(a.p_from, "start date");
    var to = optionalDate_(a.p_to, "end date");
    var limit = Math.max(1, Math.min(Number(a.p_limit) || 10, 200));
    var groups = {};
    var order = [];
    liveItemsInRange_(db, from, to).forEach(function (i) {
      if (i.package_id) return;
      var product = i.product_id ? db.get("products", i.product_id) : null;
      var category = product ? db.get("product_categories", product.category_id) : null;
      var name = product ? product.name : i.description;
      var key = (i.product_id || "") + "\u0001" + name + "\u0001" + (category ? category.name : "");
      var g = groups[key];
      if (!g) {
        g = groups[key] = { product_id: i.product_id, name: name, category_name: category ? category.name : null, qty: 0, revenue: 0, sales: {} };
        order.push(g);
      }
      g.qty += cents_(i.quantity);
      g.revenue += cents_(i.line_total);
      g.sales[i.sale_id] = true;
    });
    order.sort(function (x, y) {
      return y.revenue - x.revenue || compareText_(x.name, y.name);
    });
    return order.slice(0, limit).map(function (g) {
      return {
        product_id: g.product_id,
        name: g.name,
        category_name: g.category_name,
        quantity: fromCents_(g.qty),
        revenue: fromCents_(g.revenue),
        sale_count: Object.keys(g.sales).length,
      };
    });
  },
};

RPC_.report_menu_categories = {
  run: function (db, a) {
    requireAdmin_(db);
    var from = optionalDate_(a.p_from, "start date");
    var to = optionalDate_(a.p_to, "end date");
    var groups = {};
    var order = [];
    liveItemsInRange_(db, from, to).forEach(function (i) {
      var product = i.product_id ? db.get("products", i.product_id) : null;
      var category = product ? db.get("product_categories", product.category_id) : null;
      var label = category ? category.name : i.package_id ? "Event packages" : "Other items";
      var key = (category ? category.id : "") + "\u0001" + label;
      var g = groups[key];
      if (!g) {
        g = groups[key] = { category_id: category ? category.id : null, category_name: label, kind: category ? category.kind : null, qty: 0, revenue: 0 };
        order.push(g);
      }
      g.qty += cents_(i.quantity);
      g.revenue += cents_(i.line_total);
    });
    order.sort(function (x, y) {
      return y.revenue - x.revenue || compareText_(x.category_name, y.category_name);
    });
    return order.map(function (g) {
      return { category_id: g.category_id, category_name: g.category_name, kind: g.kind, quantity: fromCents_(g.qty), revenue: fromCents_(g.revenue) };
    });
  },
};

RPC_.report_expense_categories = {
  run: function (db, a) {
    requireAdmin_(db);
    var from = optionalDate_(a.p_from, "start date");
    var to = optionalDate_(a.p_to, "end date");
    var expenses = db.rows("expenses").filter(function (e) {
      return inRange_(e.expense_date, from, to);
    });
    return EXPENSE_CATEGORIES_.map(function (category) {
      var mine = expenses.filter(function (e) {
        return e.category === category;
      });
      return {
        category: category,
        amount: fromCents_(
          sumCents_(mine, function (e) {
            return e.amount;
          }),
        ),
        expense_count: mine.length,
      };
    });
  },
};

RPC_.report_customers = {
  run: function (db, a) {
    requireAdmin_(db);
    var from = optionalDate_(a.p_from, "start date");
    var to = optionalDate_(a.p_to, "end date");
    var limit = Math.max(1, Math.min(Number(a.p_limit) || 50, 1000));
    var stats = {};
    function entry(id) {
      return stats[id] || (stats[id] = { transactions: 0, revenue: 0, collected: 0, outstanding: 0, bookings: 0, last: null, hasSales: false });
    }
    liveSales_(db).forEach(function (s) {
      if (!s.customer_id || !inRange_(s.sale_date, from, to)) return;
      var e = entry(s.customer_id);
      e.hasSales = true;
      e.transactions += 1;
      e.revenue += cents_(s.total) - cents_(s.amount_refunded);
      e.collected += cents_(s.amount_paid) - cents_(s.amount_refunded);
      e.outstanding += cents_(s.balance_due);
      if (!e.last || s.sale_date > e.last) e.last = s.sale_date;
    });
    db.rows("bookings").forEach(function (b) {
      if (b.status === "cancelled" || !inRange_(b.event_date, from, to)) return;
      entry(b.customer_id).bookings += 1;
    });
    var rows = Object.keys(stats)
      .map(function (id) {
        var c = db.get("customers", id);
        var e = stats[id];
        return {
          customer_id: id,
          full_name: c ? c.full_name : "",
          transactions: e.transactions,
          revenue: e.revenue,
          collected: e.collected,
          outstanding: e.outstanding,
          bookings: e.bookings,
          last_sale_date: e.last,
        };
      })
      .filter(function (r) {
        return Boolean(db.get("customers", r.customer_id));
      });
    rows.sort(function (x, y) {
      return y.revenue - x.revenue || compareText_(x.full_name, y.full_name);
    });
    return rows.slice(0, limit).map(function (r) {
      r.revenue = fromCents_(r.revenue);
      r.collected = fromCents_(r.collected);
      r.outstanding = fromCents_(r.outstanding);
      return r;
    });
  },
};

// ---------------------------------------------------------------------------
// Customer relationship summary (computed when read; staff only)
// ---------------------------------------------------------------------------
function customerSummaries_(db) {
  var today = today_();
  var stats = {};
  function entry(id) {
    return (
      stats[id] ||
      (stats[id] = { bookings: 0, open: 0, lastBooking: null, next: null, sales: 0, spent: 0, outstanding: 0, lastSale: null, lastPayment: null })
    );
  }
  db.rows("bookings").forEach(function (b) {
    var e = entry(b.customer_id);
    e.bookings += 1;
    if (!b.sale_id && b.status !== "cancelled") e.open += 1;
    if (!e.lastBooking || b.created_at > e.lastBooking) e.lastBooking = b.created_at;
    if (b.event_date >= today && (b.status === "pending" || b.status === "confirmed") && (!e.next || b.event_date < e.next)) e.next = b.event_date;
  });
  liveSales_(db).forEach(function (s) {
    if (!s.customer_id) return;
    var e = entry(s.customer_id);
    e.sales += 1;
    e.spent += cents_(s.total) - cents_(s.amount_refunded);
    e.outstanding += cents_(s.balance_due);
    if (!e.lastSale || s.created_at > e.lastSale) e.lastSale = s.created_at;
  });
  livePayments_(db).forEach(function (p) {
    var ids = {};
    var sale = p.sale_id ? db.get("sales", p.sale_id) : null;
    var booking = p.booking_id ? db.get("bookings", p.booking_id) : null;
    if (sale && sale.customer_id) ids[sale.customer_id] = true;
    if (booking) ids[booking.customer_id] = true;
    Object.keys(ids).forEach(function (id) {
      var e = entry(id);
      if (!e.lastPayment || p.paid_at > e.lastPayment) e.lastPayment = p.paid_at;
    });
  });
  return db.rows("customers").map(function (c) {
    var e = stats[c.id] || entry(c.id);
    var visits = e.sales + e.open;
    var last = c.created_at;
    [e.lastBooking, e.lastSale, e.lastPayment].forEach(function (t) {
      if (t && t > last) last = t;
    });
    return {
      id: c.id,
      full_name: c.full_name,
      phone: c.phone,
      email: c.email,
      address: c.address,
      notes: c.notes,
      is_sample: c.is_sample,
      created_at: c.created_at,
      updated_at: c.updated_at,
      bookings_count: e.bookings,
      sales_count: e.sales,
      total_spent: fromCents_(e.spent),
      outstanding_balance: fromCents_(e.outstanding),
      visits: visits,
      is_returning: visits >= 2,
      last_interaction_at: last,
      next_booking_date: e.next,
    };
  });
}

// ===== 38_content.js =========================================================

/**
 * Bayfront Oasis backend · starting content and the optional sample dataset
 *
 * Starting content is limited to what is known about the business: its name,
 * the six event categories, and neutral introductory copy. No packages, menu
 * items, prices or contact details are invented; the business enters those
 * from the dashboard.
 *
 * The sample dataset is loaded only when an administrator asks for it. Every
 * sample row is flagged, never shown to website visitors, and removed in one step.
 */

function seedStartingContent_(db) {
  var skip = db.skipAudit;
  db.skipAudit = true;
  try {
    if (!db.get("business_settings", 1)) db.insert("business_settings", { id: 1 });
    var types = [
      ["weddings", "Weddings", "Ceremonies and receptions by the water.",
        "Say your vows and celebrate with the people who matter most, with the bay as your backdrop. Tell us about the day you have in mind and our team will help you plan each part of it.", 10],
      ["birthday-celebrations", "Birthday Celebrations", "Milestones and yearly traditions, marked properly.",
        "From a first birthday to a seventieth, gather your guests for good food and an easy afternoon or evening by the bay.", 20],
      ["anniversaries", "Anniversaries", "An evening set aside for the two of you, or for everyone who shared the years.",
        "Mark the years together with a quiet dinner for two or a gathering of family and friends.", 30],
      ["corporate-gatherings", "Corporate Gatherings", "Company dinners, team days and client events.",
        "Bring your team or your clients together away from the office. Share your programme and headcount and we will arrange the space and the menu around it.", 40],
      ["family-celebrations", "Family Celebrations", "Reunions, christenings, graduations and homecomings.",
        "A comfortable setting for the occasions that bring the whole family to one table.", 50],
      ["private-events", "Private Events", "The venue arranged around your own occasion.",
        "Planning something that does not fit a category? Tell us what you have in mind and we will work out the details with you.", 60],
    ];
    types.forEach(function (t) {
      if (!db.findOne("event_types", { slug: t[0] })) {
        db.insert("event_types", { slug: t[0], name: t[1], summary: t[2], description: t[3], sort_order: t[4] });
      }
    });
    var content = {
      home_hero: {
        title: "Bayfront Oasis",
        tagline: "Where Memorable Moments Meet Exceptional Hospitality.",
        description: "Experience exceptional dining, meaningful celebrations, and unforgettable gatherings at Bayfront-Oasis Events Place & Resto Bar.",
        primary_label: "Explore Our Venue",
        secondary_label: "Reserve Your Experience",
        image_url: null,
      },
      home_intro: {
        heading: "A place by the bay for the table you share and the days you celebrate.",
        body: "Bayfront Oasis is an events place and resto bar on the waterfront. Come for a meal and stay for the sunset, or let us host the occasion you have been planning.",
        image_url: null,
      },
      about: {
        heading: "A welcoming place on the waterfront",
        introduction:
          "Bayfront-Oasis Events Place & Resto Bar is a waterfront destination for dining and special occasions. It is one address for an unhurried meal, a drink as the light changes over the bay, and the celebrations that families and companies plan months ahead.",
        story_heading: "Our story",
        story: "",
        philosophy_heading: "How we host",
        philosophy:
          "We believe hospitality is attention. Guests should feel expected when they arrive and unhurried while they stay, whether they have booked a table for two or the whole venue.",
        dining_heading: "The dining experience",
        dining: "The resto bar serves food and drinks through the day and into the evening. Reserve a table ahead for sunset, or speak to us about set menus for a group.",
        highlights: [
          { title: "On the waterfront", body: "A setting beside the bay for meals and celebrations alike." },
          { title: "Events place", body: "Space for weddings, birthdays, anniversaries, corporate gatherings and private events." },
          { title: "Resto bar", body: "Food and drinks for an easy lunch, dinner, or an evening out." },
        ],
        image_url: null,
        secondary_image_url: null,
      },
      events_intro: {
        heading: "Events and celebrations",
        body: "Choose the kind of occasion you are planning to see how we can host it. Packages and pricing are arranged with our team, so send an inquiry and we will reply with what is available for your date.",
      },
      dining_intro: {
        heading: "Restaurant and bar",
        body: "Our menu, by category. Availability is updated by our team through the day.",
        image_url: null,
      },
      gallery_intro: { heading: "Gallery", body: "The bay, the rooms, the table and the celebrations held here." },
      contact_intro: {
        heading: "Visit or get in touch",
        body: "For reservations, event inquiries and anything else, reach us through the details below or send a reservation request online.",
      },
    };
    Object.keys(content).forEach(function (key) {
      if (!db.get("site_content", key)) db.insert("site_content", { key: key, content: content[key] });
    });
  } finally {
    db.skipAudit = skip;
  }
}

/** Small seeded random generator, so the sample dataset is the same each time. */
function seededRandom_(seed) {
  var a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    var t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function writeSampleAudit_(db, action, label, counts) {
  db.writeAudit({
    action: action,
    table_name: "sample_data",
    record_id: "sample",
    record_label: label,
    old_data: action === "delete" ? counts : null,
    new_data: action === "insert" ? counts : null,
  });
}

RPC_.load_sample_data = {
  write: true,
  run: function (db) {
    requireAdmin_(db, "Only an administrator can load sample data.");
    var settings = db.get("business_settings", 1);
    if (settings && settings.sample_data_loaded) fail_("23505", "Sample data is already loaded. Remove it before loading it again.");
    if (!db.rows("event_types").length) seedStartingContent_(db);

    var random = seededRandom_(4217);
    function int(n) {
      return Math.floor(random() * n);
    }
    var today = today_();
    var start = addDays_(today, -150);
    var nowMs = nowMs_();
    var counts = { sales: 0, bookings: 0, expenses: 0 };
    db.skipAudit = true;

    // Menu
    var menu = [
      ["Starters", "food", "Small plates to begin with.", [
        ["Crispy Calamari", "Lightly battered squid with garlic aioli.", 320],
        ["Tuna Kinilaw", "Fresh tuna cured in vinegar, calamansi and chili.", 360],
        ["Sisig Bites", "Sizzling chopped pork on crisp wonton cups.", 290],
      ]],
      ["Mains", "food", "Plates for the table.", [
        ["Grilled Liempo", "Charcoal-grilled pork belly with atchara.", 420],
        ["Chicken Inasal", "Half chicken marinated in calamansi and annatto.", 390],
        ["Garlic Butter Prawns", "Prawns in garlic butter with steamed rice.", 620],
        ["Seafood Kare-Kare", "Mixed seafood in peanut sauce with bagoong.", 680],
        ["Beef Salpicao", "Tender beef cubes in garlic and olive oil.", 560],
      ]],
      ["Desserts", "food", "Something sweet to finish.", [
        ["Leche Flan", "Classic caramel custard.", 180],
        ["Halo-Halo", "Shaved ice with sweet beans, fruit and ube.", 220],
      ]],
      ["Drinks", "beverage", "Juices, coffee and soft drinks.", [
        ["Fresh Mango Shake", "Ripe mango blended with ice.", 160],
        ["Calamansi Juice", "Freshly squeezed, lightly sweetened.", 120],
        ["Brewed Coffee", "Hot, by the cup.", 110],
      ]],
      ["Bar", "beverage", "Beer and cocktails.", [
        ["Local Beer", "Ice-cold bottle.", 110],
        ["Bay Sunset Cocktail", "Rum, mango and a splash of grenadine.", 280],
        ["Classic Mojito", "White rum, mint and lime.", 260],
        ["Bucket of Beer (6)", "Six bottles on ice.", 580],
      ]],
    ];
    var products = [];
    menu.forEach(function (cat, ci) {
      var category = db.insert("product_categories", { name: cat[0], kind: cat[1], description: cat[2], sort_order: (ci + 1) * 10, is_sample: true });
      cat[3].forEach(function (p, pi) {
        products.push(
          db.insert("products", { category_id: category.id, name: p[0], description: p[1], price: p[2], sort_order: (pi + 1) * 10, is_sample: true }),
        );
      });
    });
    products.sort(function (x, y) {
      return compareText_(x.name, y.name);
    });

    // Event packages
    var packageSpecs = [
      ["weddings", "Sample Wedding Package", 185000, "per_event", 80, 150,
        ["Venue use for five hours", "Plated dinner for up to 150 guests", "Basic sound system", "Bridal table styling"]],
      ["birthday-celebrations", "Sample Birthday Package", 950, "per_guest", 30, 100, ["Buffet menu", "Venue use for four hours", "Table set-up"]],
      ["corporate-gatherings", "Sample Corporate Package", 1100, "per_guest", 20, 120, ["Buffet lunch or dinner", "Projector and screen", "Coffee station"]],
    ];
    packageSpecs.forEach(function (p) {
      var type = db.findOne("event_types", { slug: p[0] });
      if (!type) return;
      db.insert("event_packages", {
        event_type_id: type.id,
        name: p[1],
        description: "A placeholder package to show how packages appear.",
        price: p[2],
        price_basis: p[3],
        min_guests: p[4],
        max_guests: p[5],
        inclusions: p[6],
        sort_order: 10,
        is_sample: true,
      });
    });

    // Customers
    var people = [
      ["Maria Santos", "Prefers a table near the water."],
      ["Jose Reyes", null],
      ["Ana Dela Cruz", "Celebrates her anniversary here each year."],
      ["Miguel Garcia", null],
      ["Carmela Bautista", "Books for company dinners."],
      ["Ramon Villanueva", null],
      ["Liza Mendoza", null],
      ["Paolo Aquino", "Allergic to shellfish."],
      ["Teresa Ramos", null],
      ["Daniel Navarro", null],
      ["Grace Fernandez", null],
      ["Victor Castillo", "Corporate account contact."],
      ["Isabel Torres", null],
      ["Northpoint Trading Corp.", "Company account. Contact: accounts office."],
    ];
    var customers = people.map(function (p, i) {
      var n = i + 1;
      return db.insert("customers", {
        full_name: p[0],
        phone: "0917 555 01" + (n < 10 ? "0" : "") + n,
        email: "guest" + n + "@example.com",
        notes: p[1],
        is_sample: true,
        created_at: manilaInstant_(addDays_(start, n * 3), "00:00:00"),
      });
    });

    function instantAt(date, minutes) {
      return new Date(Date.parse(manilaInstant_(date, "00:00:00")) + minutes * 60000).toISOString();
    }
    function pastOrNow(iso, maxBackMinutes) {
      if (Date.parse(iso) > nowMs) return new Date(nowMs - int(maxBackMinutes) * 60000).toISOString();
      return iso;
    }

    // Restaurant sales, one loop per day
    for (var day = start; day <= today; day = addDays_(day, 1)) {
      var n = 3 + int(5) + (isoWeekday_(day) >= 5 ? 3 : 0);
      for (var i = 0; i < n; i += 1) {
        var customer = random() < 0.32 ? customers[int(13)] : null;
        var ts = pastOrNow(instantAt(day, 660 + int(630)), 30);
        var sale = db.insert("sales", {
          customer_id: customer ? customer.id : null,
          category: "restaurant",
          sale_date: day,
          discount_type: random() < 0.08 ? "percent" : "none",
          discount_value: 10,
          is_sample: true,
          created_at: ts,
        });
        var lines = 1 + int(4);
        for (var j = 1; j <= lines; j += 1) {
          var product = products[int(products.length)];
          db.insert("sale_items", {
            sale_id: sale.id,
            product_id: product.id,
            description: product.name,
            quantity: 1 + int(3),
            unit_price: product.price,
            sort_order: j,
            created_at: ts,
          });
        }
        var roll = random();
        var method = roll < 0.52 ? "cash" : roll < 0.88 ? "gcash" : roll < 0.96 ? "bank_transfer" : "other";
        roll = random();
        if (!customer || roll < 0.86) {
          var refNo = null;
          if (method === "gcash") {
            refNo = String(int(1e9));
            while (refNo.length < 9) refNo = "0" + refNo;
            refNo = "GC" + refNo;
          }
          db.insert("payments", { sale_id: sale.id, kind: "payment", method: method, amount: sale.total, paid_at: ts, is_sample: true, created_at: ts, reference_no: refNo });
        } else if (roll < 0.94) {
          db.insert("payments", { sale_id: sale.id, kind: "payment", method: method, amount: Math.round(sale.total * 0.5), paid_at: ts, is_sample: true, created_at: ts });
        }
        counts.sales += 1;
      }
    }

    // Reservations and event sales
    var eventTypes = db.rows("event_types").slice().sort(function (x, y) {
      return x.sort_order - y.sort_order;
    });
    for (var b = 1; b <= 22; b += 1) {
      var date = addDays_(start, 6 + b * 8 + int(4));
      var eventType = eventTypes[(b - 1) % eventTypes.length];
      var pkg = db.find("event_packages", { event_type_id: eventType.id }).filter(function (p) {
        return p.is_sample;
      })[0];
      var guest = customers[(b * 5) % 14];
      var guests = 30 + int(90);
      var quote = !pkg ? Math.round((35000 + random() * 60000) / 100) * 100 : pkg.price_basis === "per_guest" ? pkg.price * guests : pkg.price;
      var status =
        date < addDays_(today, -2) ? (b % 9 === 0 ? "cancelled" : "completed") : date <= addDays_(today, 45) ? (b % 4 === 0 ? "pending" : "confirmed") : "pending";
      var createdMs = Date.parse(manilaInstant_(addDays_(date, -35 - int(20)), "10:00:00"));
      if (createdMs > nowMs) createdMs = nowMs - (1 + int(5)) * 86400000;
      var created = new Date(createdMs).toISOString();
      var noQuote = status === "pending" && b % 2 === 0;
      var deposit = Math.round((quote * 0.3) / 100) * 100;
      var booking = db.insert("bookings", {
        customer_id: guest.id,
        contact_name: guest.full_name,
        contact_phone: guest.phone,
        contact_email: guest.email,
        reservation_type: "event",
        event_type_id: eventType.id,
        package_id: pkg ? pkg.id : null,
        event_date: date,
        start_time: "17:00",
        end_time: "22:00",
        guest_count: guests,
        status: "pending",
        special_requests: b % 3 === 0 ? "Please arrange a table for the cake near the stage." : null,
        quoted_total: noQuote ? null : quote,
        deposit_required: noQuote ? 0 : deposit,
        source: b % 3 === 0 ? "website" : "staff",
        is_sample: true,
        created_at: created,
      });
      if (status === "confirmed" || status === "completed") {
        db.update("bookings", booking, { status: "confirmed" });
        var depositAt = new Date(createdMs + 2 * 86400000).toISOString();
        db.insert("payments", {
          booking_id: booking.id,
          kind: "payment",
          method: b % 2 === 0 ? "bank_transfer" : "gcash",
          amount: deposit,
          paid_at: depositAt,
          is_sample: true,
          created_at: depositAt,
          notes: "Reservation deposit",
        });
      }
      if (status === "completed") {
        db.update("bookings", booking, { status: "completed" });
        var saleId = RPC_.convert_booking_to_sale.run(db, { p_booking_id: booking.id });
        var eventSale = db.get("sales", saleId);
        var closeAt = manilaInstant_(date, "21:00:00");
        db.update("sales", eventSale, { created_at: closeAt });
        var due = cents_(eventSale.total) - cents_(eventSale.amount_paid);
        if (due > 0 && b % 5 !== 0) {
          db.insert("payments", {
            sale_id: saleId,
            kind: "payment",
            method: b % 3 === 0 ? "cash" : "bank_transfer",
            amount: fromCents_(due),
            paid_at: closeAt,
            is_sample: true,
            created_at: closeAt,
            notes: "Balance settled on the event day",
          });
        }
        counts.sales += 1;
      } else if (status === "cancelled") {
        db.update("bookings", booking, { status: "cancelled", cancelled_reason: "Guest changed plans" });
      }
      counts.bookings += 1;
    }

    // A few dining reservations around today
    for (var d = 1; d <= 8; d += 1) {
      var diner = customers[(d * 3) % 13];
      var minutes = 17 * 60 + 30 + 30 * (d % 5);
      db.insert("bookings", {
        customer_id: diner.id,
        contact_name: diner.full_name,
        contact_phone: diner.phone,
        contact_email: diner.email,
        reservation_type: "dining",
        event_date: addDays_(today, d - 3),
        start_time: Math.floor(minutes / 60) + ":" + (minutes % 60 < 10 ? "0" : "") + (minutes % 60),
        guest_count: 2 + (d % 6),
        status: d % 3 === 0 ? "pending" : "confirmed",
        special_requests: d % 4 === 0 ? "Window table if possible." : null,
        source: d % 2 === 0 ? "website" : "phone",
        is_sample: true,
        created_at: new Date(nowMs - (6 - (d % 5)) * 86400000 - d * 3600000).toISOString(),
      });
      counts.bookings += 1;
    }

    // Expenses
    function expense(date, category, description, payee, amount, method) {
      db.insert("expenses", { expense_date: date, category: category, description: description, payee: payee, amount: amount, payment_method: method, is_sample: true });
      counts.expenses += 1;
    }
    var rare = [
      ["maintenance", "equipment", "event_preparation", "miscellaneous"],
      ["Aircon servicing", "Replacement glassware", "Event styling materials", "Permit renewal fee"],
    ];
    for (var e = start; e <= today; e = addDays_(e, 1)) {
      var dow = isoWeekday_(e);
      var dom = Number(e.slice(8, 10));
      var month = Number(e.slice(5, 7));
      if (dow === 2 || dow === 5) expense(e, "ingredients_supplies", "Market and seafood supply", "Wet market suppliers", Math.round(9000 + random() * 9000), "cash");
      if (dom === 15 || dom === 30 || (dom === 28 && month === 2)) expense(e, "payroll", "Staff payroll", "Staff", Math.round(52000 + random() * 9000), "bank_transfer");
      if (dom === 10) expense(e, "utilities", "Electricity and water", "Utility providers", Math.round(16000 + random() * 6000), "bank_transfer");
      if (dom === 5) expense(e, "operational", "Cleaning supplies and gas", "General supplier", Math.round(6000 + random() * 3000), "cash");
      if (random() < 0.035) expense(e, rare[0][int(4)], rare[1][int(4)], "Various", Math.round(2500 + random() * 14000), "cash");
    }

    // Website samples (visible to signed-in staff only)
    [
      ["/images/stock/bay-morning.jpg", "Sample image: morning light on the bay", "waterfront"],
      ["/images/stock/venue-terrace.jpg", "Sample image: terrace dining", "venue"],
      ["/images/stock/dining-table.jpg", "Sample image: dinner service", "dining"],
      ["/images/stock/event-wedding.jpg", "Sample image: ceremony set-up", "events"],
      ["/images/stock/venue-interior.jpg", "Sample image: dining room", "interiors"],
      ["/images/stock/bar-pour.jpg", "Sample image: at the bar", "dining"],
      ["/images/stock/event-anniversary.jpg", "Sample image: long table", "events"],
      ["/images/stock/venue-pavilion.jpg", "Sample image: by the water", "waterfront"],
      ["/images/stock/dining-plate.jpg", "Sample image: from the kitchen", "dining"],
    ].forEach(function (g, i) {
      db.insert("gallery_images", { image_url: g[0], caption: g[1], category: g[2], sort_order: (i + 1) * 10, is_sample: true });
    });
    ["Wedding reception", "Company dinner"].forEach(function (detail, i) {
      db.insert("testimonials", {
        author_name: "Sample guest",
        author_detail: detail,
        quote: "This is a sample testimonial. Replace it with the words of a real guest, with their permission.",
        sort_order: (i + 1) * 10,
        is_sample: true,
      });
    });

    db.update("business_settings", db.get("business_settings", 1), { sample_data_loaded: true });
    db.skipAudit = false;
    writeSampleAudit_(db, "insert", "Sample data loaded", counts);
    return counts;
  },
};

/**
 * Removes every sample row. Sample customers, categories or products that real
 * records now depend on are kept and simply stop being marked as samples.
 */
RPC_.clear_sample_data = {
  write: true,
  run: function (db) {
    requireAdmin_(db, "Only an administrator can remove sample data.");
    db.skipAudit = true;
    var sampleSales = {};
    var sampleBookings = {};
    db.rows("sales").forEach(function (s) {
      if (s.is_sample) sampleSales[s.id] = true;
    });
    db.rows("bookings").forEach(function (b) {
      if (b.is_sample) sampleBookings[b.id] = true;
    });
    function removeWhere(table, test) {
      var doomed = db.rows(table).filter(test);
      doomed.forEach(function (row) {
        db.remove(table, row);
      });
      return doomed.length;
    }

    db.rows("bookings")
      .filter(function (b) {
        return b.sale_id && sampleSales[b.sale_id];
      })
      .forEach(function (b) {
        db.update("bookings", b, { sale_id: null });
      });
    removeWhere("payments", function (p) {
      return p.is_sample || (p.sale_id && sampleSales[p.sale_id]) || (p.booking_id && sampleBookings[p.booking_id]);
    });
    var counts = {
      sales: removeWhere("sales", function (s) {
        return s.is_sample;
      }),
      bookings: removeWhere("bookings", function (b) {
        return b.is_sample;
      }),
      expenses: removeWhere("expenses", function (e) {
        return e.is_sample;
      }),
    };
    removeWhere("notifications", function (n) {
      if (!n.link || n.link.indexOf("/admin/reservations/") !== 0) return false;
      return !db.get("bookings", n.link.slice("/admin/reservations/".length));
    });
    ["gallery_images", "testimonials", "event_packages"].forEach(function (table) {
      removeWhere(table, function (r) {
        return r.is_sample;
      });
    });
    db.rows("customers")
      .filter(function (c) {
        return c.is_sample;
      })
      .forEach(function (c) {
        if (db.find("bookings", { customer_id: c.id }).length || db.find("sales", { customer_id: c.id }).length) {
          db.update("customers", c, { is_sample: false });
        } else db.remove("customers", c);
      });
    removeWhere("products", function (p) {
      return p.is_sample;
    });
    db.rows("product_categories")
      .filter(function (c) {
        return c.is_sample;
      })
      .forEach(function (c) {
        if (db.find("products", { category_id: c.id }).length) db.update("product_categories", c, { is_sample: false });
        else db.remove("product_categories", c);
      });
    db.update("business_settings", db.get("business_settings", 1), { sample_data_loaded: false });
    db.skipAudit = false;
    writeSampleAudit_(db, "delete", "Sample data removed", counts);
    return counts;
  },
};

// ===== 40_query.js ===========================================================

/**
 * Bayfront Oasis backend · reading and writing tables on behalf of the website
 *
 * Requests describe a query the way the website's data layer builds it:
 *   { table, select: "*, customer:customers(full_name)", filters: [...],
 *     order: [...], range: [0, 24], count: "exact", head: false,
 *     single: "single" | "maybe" | null, values, onConflict }
 *
 * Every row passes the table's read rule before it is filtered, joined,
 * counted or returned, and every write passes the table's insert / update /
 * remove rule (10_schema.js). Internal tables (sessions, files) are never exposed.
 */

// ---------------------------------------------------------------------------
// Parsing the select list: "*, alias:table!hint!inner(col, nested(col))"
// ---------------------------------------------------------------------------
var SELECT_CACHE_ = {};

function splitTopLevel_(text) {
  var parts = [];
  var depth = 0;
  var quoted = false;
  var current = "";
  for (var i = 0; i < text.length; i += 1) {
    var ch = text.charAt(i);
    if (ch === '"') quoted = !quoted;
    if (!quoted) {
      if (ch === "(") depth += 1;
      if (ch === ")") depth -= 1;
      if (ch === "," && depth === 0) {
        parts.push(current);
        current = "";
        continue;
      }
    }
    current += ch;
  }
  if (current.trim() !== "") parts.push(current);
  return parts
    .map(function (p) {
      return p.trim();
    })
    .filter(function (p) {
      return p !== "";
    });
}

function parseSelect_(text) {
  var key = text || "*";
  if (SELECT_CACHE_[key]) return SELECT_CACHE_[key];
  var items = splitTopLevel_(key.replace(/\s+/g, " ")).map(function (part) {
    var open = part.indexOf("(");
    if (open !== -1) {
      if (part.charAt(part.length - 1) !== ")") fail_("PGRST100", 'Could not read the select list near "' + part + '".');
      var head = part.slice(0, open).trim();
      var alias = null;
      var colon = head.indexOf(":");
      if (colon !== -1) {
        alias = head.slice(0, colon).trim();
        head = head.slice(colon + 1).trim();
      }
      var bits = head.split("!");
      var embed = { type: "embed", table: bits[0].trim(), alias: alias || bits[0].trim(), hint: null, inner: false };
      bits.slice(1).forEach(function (b) {
        b = b.trim();
        if (b === "inner") embed.inner = true;
        else if (b !== "left") embed.hint = b;
      });
      embed.children = parseSelect_(part.slice(open + 1, -1));
      return embed;
    }
    if (part === "*") return { type: "star" };
    var name = part;
    var label = null;
    var c = name.indexOf(":");
    if (c !== -1 && name.indexOf("::") !== c) {
      label = name.slice(0, c).trim();
      name = name.slice(c + 1).trim();
    }
    name = name.split("::")[0].trim();
    return { type: "col", name: name, alias: label || name };
  });
  SELECT_CACHE_[key] = items;
  return items;
}

// ---------------------------------------------------------------------------
// Relationships between tables, from the declared links (refs)
// ---------------------------------------------------------------------------
function resolveRelation_(parentDef, targetName, hint) {
  var targetDef = table_(targetName);
  if (targetDef.internal) fail_("PGRST200", 'Could not find a relationship between "' + parentDef.name + '" and "' + targetName + '".');
  var found = [];
  Object.keys(parentDef.refs || {}).forEach(function (col) {
    if (parentDef.refs[col][0] === targetName) found.push({ kind: "one", column: col, constraint: parentDef.name + "_" + col + "_fkey" });
  });
  Object.keys(targetDef.refs || {}).forEach(function (col) {
    if (targetDef.refs[col][0] === parentDef.name) found.push({ kind: "many", column: col, constraint: targetName + "_" + col + "_fkey" });
  });
  if (hint) {
    found = found.filter(function (r) {
      return r.column === hint || r.constraint === hint;
    });
  }
  if (found.length === 0) fail_("PGRST200", 'Could not find a relationship between "' + parentDef.name + '" and "' + targetName + '".');
  if (found.length > 1) {
    fail_("PGRST201", 'More than one relationship was found between "' + parentDef.name + '" and "' + targetName + '". Name the column to use, e.g. ' + targetName + "!" + found[0].column + ".");
  }
  return found[0];
}

// ---------------------------------------------------------------------------
// Values and comparisons
// ---------------------------------------------------------------------------
function columnPath_(column) {
  var m = /^([a-z0-9_]+)(->>?)([a-z0-9_]+)$/i.exec(column);
  if (m) return { base: m[1], arrow: m[2], key: m[3] };
  return { base: column, arrow: null, key: null };
}

function readPath_(row, path) {
  var value = row[path.base];
  if (!path.arrow) return value === undefined ? null : value;
  if (value === null || value === undefined || typeof value !== "object") return null;
  var inner = value[path.key];
  if (inner === undefined || inner === null) return null;
  if (path.arrow === "->>") return typeof inner === "object" ? JSON.stringify(inner) : String(inner);
  return inner;
}

function typeOfPath_(def, path) {
  if (path.arrow === "->>") return "text";
  if (path.arrow === "->") return "json";
  if (!Object.prototype.hasOwnProperty.call(def.types, path.base)) {
    fail_("42703", 'Column "' + path.base + '" does not exist on "' + def.name + '".');
  }
  if (def.hidden && def.hidden.indexOf(path.base) !== -1) fail_("42501", 'Column "' + path.base + '" cannot be read.');
  return def.types[path.base];
}

function coerceFilterValue_(type, value) {
  if (value === null || value === undefined) return null;
  switch (type) {
    case "int":
    case "num": {
      var n = Number(value);
      if (value === "" || !isFinite(n)) fail_("22P02", 'Invalid number "' + value + '".');
      return n;
    }
    case "bool":
      if (value === true || value === "true") return true;
      if (value === false || value === "false") return false;
      fail_("22P02", 'Invalid true/false value "' + value + '".');
      break;
    case "ts":
      return normalizeTimestamp_(value);
    case "date":
      return String(value).slice(0, 10);
    case "time":
      return normalizeTime_(value);
    case "json":
      return typeof value === "string" ? value : value;
    default:
      return String(value);
  }
}

function compareValues_(type, a, b) {
  if (type === "int" || type === "num") return Number(a) - Number(b);
  if (type === "bool") return (a ? 1 : 0) - (b ? 1 : 0);
  var x = typeof a === "object" ? JSON.stringify(a) : String(a);
  var y = typeof b === "object" ? JSON.stringify(b) : String(b);
  if (type === "text") {
    var lx = x.toLowerCase();
    var ly = y.toLowerCase();
    if (lx !== ly) return lx < ly ? -1 : 1;
  }
  return x < y ? -1 : x > y ? 1 : 0;
}

var LIKE_CACHE_ = {};
function likeRegex_(pattern, insensitive) {
  var key = (insensitive ? "i:" : "s:") + pattern;
  if (LIKE_CACHE_[key]) return LIKE_CACHE_[key];
  var source = "";
  for (var i = 0; i < pattern.length; i += 1) {
    var ch = pattern.charAt(i);
    if (ch === "\\" && i + 1 < pattern.length) {
      i += 1;
      source += pattern.charAt(i).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    } else if (ch === "%" || ch === "*") source += "[\\s\\S]*";
    else if (ch === "_") source += "[\\s\\S]";
    else source += ch.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }
  var re = new RegExp("^" + source + "$", insensitive ? "i" : "");
  LIKE_CACHE_[key] = re;
  return re;
}

function containsValue_(haystack, needle) {
  if (haystack === null || haystack === undefined) return false;
  if (Array.isArray(needle)) {
    if (!Array.isArray(haystack)) return false;
    return needle.every(function (n) {
      return haystack.some(function (h) {
        return JSON.stringify(h) === JSON.stringify(n);
      });
    });
  }
  if (needle && typeof needle === "object") {
    if (typeof haystack !== "object") return false;
    return Object.keys(needle).every(function (k) {
      return containsValue_(haystack[k], needle[k]) || JSON.stringify(haystack[k]) === JSON.stringify(needle[k]);
    });
  }
  return JSON.stringify(haystack) === JSON.stringify(needle);
}

// ---------------------------------------------------------------------------
// Filters. A filter is { column, op, value } or { or: "a.eq.1,b.is.null" }.
// A column such as "sales.category" filters the embedded resource "sales".
// ---------------------------------------------------------------------------
var FILTER_OPS_ = ["eq", "neq", "gt", "gte", "lt", "lte", "like", "ilike", "is", "in", "cs", "contains"];

function compileCondition_(def, column, op, value, negate) {
  if (FILTER_OPS_.indexOf(op) === -1) fail_("PGRST100", 'Unknown filter "' + op + '".');
  var path = columnPath_(column);
  var type = typeOfPath_(def, path);
  var test;
  if (op === "is") {
    var expected = value === null || value === "null" ? null : value === true || value === "true" ? true : value === false || value === "false" ? false : undefined;
    if (expected === undefined) fail_("PGRST100", '"is" accepts null, true or false.');
    test = function (row) {
      var v = readPath_(row, path);
      return expected === null ? v === null : v === expected;
    };
  } else if (op === "in") {
    var list = (Array.isArray(value) ? value : [value]).map(function (v) {
      return coerceFilterValue_(type, v);
    });
    test = function (row) {
      var v = readPath_(row, path);
      if (v === null) return false;
      for (var i = 0; i < list.length; i += 1) if (list[i] !== null && compareValues_(type, v, list[i]) === 0 && String(v) === String(list[i])) return true;
      return false;
    };
  } else if (op === "like" || op === "ilike") {
    var re = likeRegex_(String(value), op === "ilike");
    test = function (row) {
      var v = readPath_(row, path);
      return v !== null && re.test(String(v));
    };
  } else if (op === "cs" || op === "contains") {
    var needle = typeof value === "string" && (type === "json" || /^[[{]/.test(value)) ? JSON.parse(value) : value;
    test = function (row) {
      return containsValue_(readPath_(row, path), needle);
    };
  } else {
    var target = coerceFilterValue_(type, value);
    test = function (row) {
      var v = readPath_(row, path);
      if (v === null || target === null) return false;
      var c = compareValues_(type, v, target);
      if (op === "eq") return c === 0 && (type === "text" || type === "json" ? String(v) === String(target) : true);
      if (op === "neq") return !(c === 0 && (type === "text" || type === "json" ? String(v) === String(target) : true));
      if (op === "gt") return c > 0;
      if (op === "gte") return c >= 0;
      if (op === "lt") return c < 0;
      return c <= 0;
    };
  }
  if (!negate) return test;
  return function (row) {
    return !test(row);
  };
}

function unquote_(value) {
  var v = value.trim();
  if (v.length >= 2 && v.charAt(0) === '"' && v.charAt(v.length - 1) === '"') return v.slice(1, -1).replace(/\\"/g, '"');
  return v;
}

/** Parses PostgREST logic strings: "a.eq.1,b.ilike.%x%,and(c.gte.2,c.lte.5)". */
function compileLogic_(def, text, combine) {
  var tests = splitTopLevel_(text).map(function (part) {
    var group = /^(not\.)?(and|or)\(([\s\S]*)\)$/.exec(part);
    if (group) {
      var inner = compileLogic_(def, group[3], group[2]);
      return group[1]
        ? function (row) {
            return !inner(row);
          }
        : inner;
    }
    var m = /^([a-z0-9_]+(?:->>?[a-z0-9_]+)?)\.(not\.)?([a-z]+)\.([\s\S]*)$/i.exec(part);
    if (!m) fail_("PGRST100", 'Could not read the filter "' + part + '".');
    var op = m[3];
    var raw = m[4];
    var value;
    if (op === "in") {
      var list = /^\(([\s\S]*)\)$/.exec(raw);
      if (!list) fail_("PGRST100", 'Could not read the list in "' + part + '".');
      value = splitTopLevel_(list[1]).map(unquote_);
    } else if (op === "cs") {
      value = raw;
    } else {
      value = unquote_(raw);
    }
    return compileCondition_(def, m[1], op, value, Boolean(m[2]));
  });
  if (combine === "and") {
    return function (row) {
      for (var i = 0; i < tests.length; i += 1) if (!tests[i](row)) return false;
      return true;
    };
  }
  return function (row) {
    for (var i = 0; i < tests.length; i += 1) if (tests[i](row)) return true;
    return false;
  };
}

/** Splits filters into those on the table itself and those on embedded resources. */
function compileFilters_(def, filters, embedsByAlias) {
  var root = [];
  var nested = {};
  (filters || []).forEach(function (f) {
    if (f.or !== undefined) {
      var target = f.referencedTable || null;
      if (target) {
        var embed = embedsByAlias[target];
        if (!embed) fail_("PGRST100", 'Filter on "' + target + '", which is not in the select list.');
        (nested[target] = nested[target] || []).push(compileLogic_(table_(embed.table), f.or, "or"));
      } else root.push(compileLogic_(def, f.or, "or"));
      return;
    }
    var column = String(f.column || "");
    var dot = column.indexOf(".");
    if (dot !== -1 && column.indexOf("->") === -1) {
      var alias = column.slice(0, dot);
      var e = embedsByAlias[alias];
      if (!e) fail_("PGRST100", 'Filter on "' + alias + '", which is not in the select list.');
      (nested[alias] = nested[alias] || []).push(compileCondition_(table_(e.table), column.slice(dot + 1), f.op, f.value, Boolean(f.not)));
      return;
    }
    root.push(compileCondition_(def, column, f.op, f.value, Boolean(f.not)));
  });
  return { root: root, nested: nested };
}

// ---------------------------------------------------------------------------
// Reading
// ---------------------------------------------------------------------------
function readableRows_(db, def) {
  if (def.internal) fail_("42501", 'The table "' + def.name + '" is not available.');
  var ctx = db.ctx;
  var rule = def.read;
  if (!rule) return [];
  var rows = def.view ? def.rows(db) : db.rows(def.name);
  if (def.view && !rule(ctx, null, db)) return [];
  if (def.view) return rows;
  return rows.filter(function (row) {
    return rule(ctx, row, db);
  });
}

function canRead_(db, def, row) {
  if (!row || !def.read) return false;
  return Boolean(def.read(db.ctx, row, db));
}

/** Attaches embedded resources to each row: { row, embeds: { alias: value } }. */
function attachEmbeds_(db, def, items, embedList, nestedFilters) {
  embedList.forEach(function (embed) {
    var rel = resolveRelation_(def, embed.table, embed.hint);
    var targetDef = table_(embed.table);
    var filters = nestedFilters[embed.alias] || [];
    var childEmbeds = embed.children.filter(function (c) {
      return c.type === "embed";
    });
    items.forEach(function (item) {
      var related;
      if (rel.kind === "one") {
        var value = item.row[rel.column];
        var r = value === null || value === undefined ? null : targetDef.view ? null : db.get(embed.table, value);
        related = r && canRead_(db, targetDef, r) ? [r] : [];
      } else {
        var match = {};
        match[rel.column] = item.row[def.key];
        related = db.find(embed.table, match).filter(function (r2) {
          return canRead_(db, targetDef, r2);
        });
      }
      related = related.filter(function (r3) {
        for (var i = 0; i < filters.length; i += 1) if (!filters[i](r3)) return false;
        return true;
      });
      var children = related.map(function (r4) {
        return { row: r4, embeds: {} };
      });
      if (childEmbeds.length) attachEmbeds_(db, targetDef, children, childEmbeds, {});
      item.embeds[embed.alias] = { kind: rel.kind, inner: embed.inner, filtered: filters.length > 0, items: children, spec: embed, def: targetDef };
    });
  });
}

function projectItem_(def, item, selectItems) {
  var out = {};
  selectItems.forEach(function (s) {
    if (s.type === "star") {
      def.columnNames.forEach(function (col) {
        if (def.hidden.indexOf(col) === -1) out[col] = item.row[col] === undefined ? null : clone_(item.row[col]);
      });
    } else if (s.type === "col") {
      var path = columnPath_(s.name);
      typeOfPath_(def, path);
      out[path.arrow ? path.key : s.alias] = clone_(readPath_(item.row, path));
    }
  });
  selectItems.forEach(function (s) {
    if (s.type !== "embed") return;
    var e = item.embeds[s.alias];
    var projected = e.items.map(function (child) {
      return projectItem_(e.def, child, s.children);
    });
    out[s.alias] = e.kind === "one" ? (projected.length ? projected[0] : null) : projected;
  });
  return out;
}

function orderRows_(def, items, order) {
  if (!order || !order.length) return items;
  var specs = order.map(function (o) {
    var path = columnPath_(o.column);
    var type = typeOfPath_(def, path);
    var ascending = o.ascending !== false;
    var nullsFirst = o.nullsFirst === undefined || o.nullsFirst === null ? !ascending : Boolean(o.nullsFirst);
    return { path: path, type: type, ascending: ascending, nullsFirst: nullsFirst };
  });
  return items
    .map(function (item, index) {
      return { item: item, index: index };
    })
    .sort(function (x, y) {
      for (var i = 0; i < specs.length; i += 1) {
        var s = specs[i];
        var a = readPath_(x.item.row, s.path);
        var b = readPath_(y.item.row, s.path);
        if (a === null && b === null) continue;
        if (a === null) return s.nullsFirst ? -1 : 1;
        if (b === null) return s.nullsFirst ? 1 : -1;
        var c = compareValues_(s.type, a, b);
        if (c !== 0) return s.ascending ? c : -c;
      }
      return x.index - y.index;
    })
    .map(function (w) {
      return w.item;
    });
}

/** Rows a request selects, after read rules, filters and joins, before ordering. */
function matchingItems_(db, def, req, selectItems) {
  var embedList = selectItems.filter(function (s) {
    return s.type === "embed";
  });
  var embedsByAlias = {};
  embedList.forEach(function (e) {
    embedsByAlias[e.alias] = e;
  });
  var compiled = compileFilters_(def, req.filters, embedsByAlias);

  var candidates;
  var firstEq = (req.filters || []).filter(function (f) {
    return f.op === "eq" && f.column && f.column.indexOf(".") === -1 && f.column.indexOf("->") === -1 && !f.not;
  })[0];
  if (firstEq && !def.view && def.types[firstEq.column] !== "text" && firstEq.value !== null) {
    var match = {};
    match[firstEq.column] = coerceFilterValue_(def.types[firstEq.column], firstEq.value);
    candidates = db.find(def.name, match).filter(function (row) {
      return canRead_(db, def, row);
    });
  } else {
    candidates = readableRows_(db, def);
  }
  var items = [];
  for (var i = 0; i < candidates.length; i += 1) {
    var ok = true;
    for (var j = 0; j < compiled.root.length; j += 1) {
      if (!compiled.root[j](candidates[i])) {
        ok = false;
        break;
      }
    }
    if (ok) items.push({ row: candidates[i], embeds: {} });
  }
  if (embedList.length) {
    attachEmbeds_(db, def, items, embedList, compiled.nested);
    items = items.filter(function (item) {
      return embedList.every(function (e) {
        var attached = item.embeds[e.alias];
        return !attached.inner || attached.items.length > 0;
      });
    });
  }
  return items;
}

function shapeResult_(def, items, req, selectItems, countValue) {
  var result = { data: null, count: countValue === undefined ? null : countValue };
  if (req.head) return result;
  var rows = items.map(function (item) {
    return projectItem_(def, item, selectItems);
  });
  if (req.single) {
    if (rows.length === 1) result.data = rows[0];
    else if (rows.length === 0 && req.single === "maybe") result.data = null;
    else fail_("PGRST116", rows.length === 0 ? "The record was not found." : "More than one record matched.", "The result contains " + rows.length + " rows");
  } else result.data = rows;
  return result;
}

var CHECKED_SELECTS_ = {};

/** Fails on unknown columns or joins even when there are no rows to read yet. */
function checkSelect_(def, items, cacheKey) {
  if (cacheKey && CHECKED_SELECTS_[cacheKey]) return;
  items.forEach(function (s) {
    if (s.type === "col") typeOfPath_(def, columnPath_(s.name));
    if (s.type === "embed") {
      resolveRelation_(def, s.table, s.hint);
      checkSelect_(table_(s.table), s.children, null);
    }
  });
  if (cacheKey) CHECKED_SELECTS_[cacheKey] = true;
}

function apiSelect_(db, req) {
  var def = table_(req.table);
  var selectItems = parseSelect_(req.select || "*");
  checkSelect_(def, selectItems, def.name + "|" + (req.select || "*"));
  var items = matchingItems_(db, def, req, selectItems);
  items = orderRows_(def, items, req.order);
  var count = req.count === "exact" || req.count === "planned" || req.count === "estimated" ? items.length : undefined;
  if (req.range) {
    var from = Math.max(0, Number(req.range[0]) || 0);
    var to = Number(req.range[1]);
    items = items.slice(from, isFinite(to) ? to + 1 : undefined);
  } else if (req.limit !== undefined && req.limit !== null) {
    items = items.slice(0, Math.max(0, Number(req.limit)));
  }
  return shapeResult_(def, items, req, selectItems, count);
}

// ---------------------------------------------------------------------------
// Writing
// ---------------------------------------------------------------------------
function writeRule_(def, kind) {
  if (def.internal || def.view) fail_("42501", 'The table "' + def.name + '" cannot be changed.');
  var rule = def[kind];
  if (!rule) {
    var verbs = { insert: "add records to", update: "change records in", remove: "delete records from" };
    fail_("42501", "You do not have permission to " + verbs[kind] + " " + def.name.replace(/_/g, " ") + ".");
  }
  return rule;
}

function checkColumns_(def, rule, values) {
  Object.keys(values).forEach(function (col) {
    if (!Object.prototype.hasOwnProperty.call(def.types, col)) fail_("PGRST204", 'Could not find the "' + col + '" column of "' + def.name + '".');
    var allowed =
      rule.columns === "all" ? def.hidden.indexOf(col) === -1 && def.computed.indexOf(col) === -1 : rule.columns.indexOf(col) !== -1;
    if (!allowed) fail_("42501", 'The "' + col.replace(/_/g, " ") + '" field cannot be set directly.');
  });
}

function returning_(db, def, rows, req) {
  if (!req.select && !req.single) return { data: null, count: null };
  var selectItems = parseSelect_(req.select || "*");
  checkSelect_(def, selectItems, def.name + "|" + (req.select || "*"));
  var items = rows
    .map(function (row) {
      return db.get(def.name, row[def.key]);
    })
    .filter(function (row) {
      return row && canRead_(db, def, row);
    })
    .map(function (row) {
      return { row: row, embeds: {} };
    });
  var embeds = selectItems.filter(function (s) {
    return s.type === "embed";
  });
  if (embeds.length) attachEmbeds_(db, def, items, embeds, {});
  return shapeResult_(def, items, req, selectItems, req.count ? rows.length : undefined);
}

function apiInsert_(db, req) {
  var def = table_(req.table);
  var rule = writeRule_(def, "insert");
  var list = Array.isArray(req.values) ? req.values : [req.values];
  if (!list.length || !list[0] || typeof list[0] !== "object") fail_("22023", "Nothing to save.");
  var saved = list.map(function (values) {
    checkColumns_(def, rule, values);
    if (!rule.allow(db.ctx, values, db)) fail_("42501", "You do not have permission to add this record.");
    return db.insert(def.name, values);
  });
  return returning_(db, def, saved, req);
}

function requireFilters_(req, verb) {
  if (!req.filters || !req.filters.length) fail_("21000", verb + " requires a filter, so that only the intended records change.");
}

function apiUpdate_(db, req) {
  var def = table_(req.table);
  var rule = writeRule_(def, "update");
  requireFilters_(req, "Updating");
  if (!req.values || typeof req.values !== "object" || Array.isArray(req.values)) fail_("22023", "Nothing to save.");
  checkColumns_(def, rule, req.values);
  var targets = matchingItems_(db, def, req, [{ type: "star" }])
    .map(function (i) {
      return i.row;
    })
    .filter(function (row) {
      return rule.allow(db.ctx, row, db);
    });
  var saved = targets.map(function (row) {
    return db.update(def.name, row, req.values);
  });
  return returning_(db, def, saved, req);
}

function apiUpsert_(db, req) {
  var def = table_(req.table);
  var list = Array.isArray(req.values) ? req.values : [req.values];
  var conflict = (req.onConflict || def.key).split(",").map(function (c) {
    return c.trim();
  });
  var saved = list.map(function (values) {
    var match = {};
    conflict.forEach(function (c) {
      if (values[c] === undefined || values[c] === null) fail_("22023", 'A value for "' + c + '" is required.');
      match[c] = coerceValue_(def.types[c], values[c], c);
    });
    var existing = db.find(def.name, match)[0];
    if (existing) {
      var rule = writeRule_(def, "update");
      checkColumns_(def, rule, values);
      if (!canRead_(db, def, existing) || !rule.allow(db.ctx, existing, db)) fail_("42501", "You do not have permission to change this record.");
      return db.update(def.name, existing, values);
    }
    var insertRule = writeRule_(def, "insert");
    checkColumns_(def, insertRule, values);
    if (!insertRule.allow(db.ctx, values, db)) fail_("42501", "You do not have permission to add this record.");
    return db.insert(def.name, values);
  });
  return returning_(db, def, saved, req);
}

function apiDelete_(db, req) {
  var def = table_(req.table);
  var rule = writeRule_(def, "remove");
  requireFilters_(req, "Deleting");
  var targets = matchingItems_(db, def, req, [{ type: "star" }])
    .map(function (i) {
      return i.row;
    })
    .filter(function (row) {
      return rule.allow(db.ctx, row, db);
    });
  var gone = targets.map(function (row) {
    var copy = clone_(row);
    db.remove(def.name, row);
    return copy;
  });
  if (!req.select) return { data: null, count: req.count ? gone.length : null };
  var selectItems = parseSelect_(req.select);
  return shapeResult_(
    def,
    gone.map(function (row) {
      return { row: row, embeds: {} };
    }),
    req,
    selectItems.filter(function (s) {
      return s.type !== "embed";
    }),
    req.count ? gone.length : undefined,
  );
}

// ===== 50_auth.js ============================================================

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

// ===== 55_files.js ===========================================================

/**
 * Bayfront Oasis backend · stored files
 *
 *   media     website and menu images. Anyone with the link can view them.
 *             Staff may upload, replace and delete.
 *   receipts  expense documents. Private. Administrators only; downloaded
 *             through the backend, never by public link.
 *
 * The "files" tab maps each bucket/path to the stored file (a Google Drive
 * file in Apps Script, a local file in development).
 */

var BUCKETS_ = {
  media: { isPublic: true, maxBytes: 8388608, types: ["image/jpeg", "image/png", "image/webp", "image/avif"], access: "staff" },
  receipts: { isPublic: false, maxBytes: 10485760, types: ["image/jpeg", "image/png", "image/webp", "application/pdf"], access: "admin" },
};

function bucket_(db, name) {
  var b = BUCKETS_[name];
  if (!b) fail_("22023", 'Unknown storage bucket "' + name + '".');
  var allowed = b.access === "admin" ? db.ctx.isAdmin : db.ctx.isStaff;
  if (!allowed) fail_("42501", b.access === "admin" ? "Only an administrator can manage these documents." : "Only staff can manage these files.");
  return b;
}

function checkPath_(path) {
  var p = String(path || "");
  if (!p || p.length > 300 || /(^|\/)\.\.?(\/|$)/.test(p) || /^\//.test(p) || /[\\:*?"<>|]/.test(p)) fail_("22023", "That file name is not allowed.");
  return p;
}

function base64Size_(b64) {
  var s = String(b64 || "").replace(/\s/g, "");
  var padding = s.slice(-2) === "==" ? 2 : s.slice(-1) === "=" ? 1 : 0;
  return Math.floor((s.length * 3) / 4) - padding;
}

var STORAGE_ = {};

STORAGE_.upload = {
  write: true,
  run: function (db, req) {
    var b = bucket_(db, req.bucket);
    var path = checkPath_(req.path);
    var type = String(req.contentType || "").toLowerCase();
    if (b.types.indexOf(type) === -1) fail_("415", "This kind of file is not accepted here.");
    var size = base64Size_(req.base64);
    if (size <= 0) fail_("22023", "The file is empty.");
    if (size > b.maxBytes) fail_("413", "The file is larger than " + Math.round(b.maxBytes / 1048576) + " MB.");
    var existing = db.findOne("files", { bucket: req.bucket, path: path });
    if (existing && !req.upsert) fail_("23505", "A file with this name already exists.");
    var store = platform_().files();
    var stored = store.put(req.bucket, path, req.base64, type, b.isPublic);
    if (existing) {
      store.remove(existing.storage_id);
      db.update("files", existing, { storage_id: stored.storageId, content_type: type, size: size, public_url: stored.publicUrl || null });
    } else {
      db.insert("files", {
        bucket: req.bucket,
        path: path,
        storage_id: stored.storageId,
        content_type: type,
        size: size,
        public_url: stored.publicUrl || null,
        created_by: db.ctx.user ? db.ctx.user.id : null,
      });
    }
    return { path: path, fullPath: req.bucket + "/" + path, url: stored.publicUrl || null };
  },
};

STORAGE_.remove = {
  write: true,
  run: function (db, req) {
    bucket_(db, req.bucket);
    var rows = [];
    (Array.isArray(req.paths) ? req.paths : []).forEach(function (path) {
      rows.push(db.findOne("files", { bucket: req.bucket, path: String(path) }));
    });
    // Website images are known by the public address upload returned.
    (Array.isArray(req.urls) ? req.urls : []).forEach(function (url) {
      rows.push(db.findOne("files", { bucket: req.bucket, public_url: String(url) }));
    });
    var store = platform_().files();
    var removed = [];
    rows.forEach(function (row) {
      if (!row) return;
      try {
        store.remove(row.storage_id);
      } catch (e) {
        // The stored file is already gone; forget the record anyway.
      }
      db.remove("files", row);
      removed.push({ name: row.path });
    });
    return removed;
  },
};

STORAGE_.download = {
  run: function (db, req) {
    bucket_(db, req.bucket);
    var row = db.findOne("files", { bucket: req.bucket, path: String(req.path || "") });
    if (!row) fail_("404", "The file was not found.");
    var file = platform_().files().get(row.storage_id);
    return { base64: file.base64, contentType: row.content_type || file.contentType, name: row.path.split("/").pop() };
  },
};

// ===== 60_api.js =============================================================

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

// ===== 70_apps_script.js =====================================================

/**
 * Bayfront Oasis backend · Google Apps Script entry points and storage
 *
 * doPost / doGet   the web app the website talks to
 * setup()          run once from the Apps Script editor: creates the tabs,
 *                  formats them as plain text and adds the starting content
 *
 * Storage layout: one tab per table, row 1 holds the column names, one record
 * per row. Every cell is formatted as plain text so Sheets never turns a value
 * into a date, number or formula. Values that start with = + - @ or ' are
 * written with a leading apostrophe, which Sheets keeps out of the value.
 * Counters for reference numbers live in the script properties.
 */

/* global SpreadsheetApp, PropertiesService, DriveApp, Utilities, ContentService, Session */

function doPost(e) {
  var req;
  try {
    req = JSON.parse(e && e.postData ? e.postData.contents : "");
  } catch (err) {
    req = null;
  }
  var res = req ? handleRequest_(req) : { ok: false, data: null, count: null, error: { code: "22023", message: "The request could not be read." } };
  return ContentService.createTextOutput(JSON.stringify(res)).setMimeType(ContentService.MimeType.JSON);
}

function doGet() {
  var res = { ok: true, data: { service: "Bayfront Oasis API", time: new Date().toISOString() }, count: null };
  return ContentService.createTextOutput(JSON.stringify(res)).setMimeType(ContentService.MimeType.JSON);
}

// ---------------------------------------------------------------------------
// One-time setup (and safe to run again after an update)
// ---------------------------------------------------------------------------
function setup() {
  var ss = spreadsheet_();
  PropertiesService.getScriptProperties().setProperty("BAYFRONT_SHEET_ID", ss.getId());
  platform_().secret("BAYFRONT_PEPPER");
  storedTableNames_().forEach(function (name) {
    ensureSheet_(ss, table_(name));
  });
  var first = ss.getSheets()[0];
  if (first && first.getName() === "Sheet1" && first.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(first);

  platform_().withLock(function () {
    var db = new Db(sheetAdapter_(), { user: null, isStaff: true, isAdmin: true, system: true });
    seedStartingContent_(db);
    if (db.isDirty()) db.commit();
  });
  driveFiles_().folder("media");
  driveFiles_().folder("receipts");
  Logger.log("Setup complete. Next: Deploy > New deployment > Web app (Execute as: Me, Who has access: Anyone). Copy the web app URL into VITE_API_URL.");
}

function spreadsheet_() {
  var id = PropertiesService.getScriptProperties().getProperty("BAYFRONT_SHEET_ID");
  return id ? SpreadsheetApp.openById(id) : SpreadsheetApp.getActiveSpreadsheet();
}

function ensureSheet_(ss, def) {
  var sheet = ss.getSheetByName(def.name);
  if (!sheet) sheet = ss.insertSheet(def.name);
  sheet.getRange(1, 1, sheet.getMaxRows(), sheet.getMaxColumns()).setNumberFormat("@");
  var lastCol = sheet.getLastColumn();
  var header = lastCol > 0 ? sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(String) : [];
  var missing = def.columnNames.filter(function (c) {
    return header.indexOf(c) === -1;
  });
  if (missing.length) {
    var start = header.length + 1;
    if (sheet.getMaxColumns() < header.length + missing.length) sheet.insertColumnsAfter(sheet.getMaxColumns(), header.length + missing.length - sheet.getMaxColumns());
    sheet.getRange(1, start, 1, missing.length).setValues([missing]);
    sheet.getRange(1, start, sheet.getMaxRows(), missing.length).setNumberFormat("@");
  }
  sheet.setFrozenRows(1);
  sheet.getRange(1, 1, 1, sheet.getLastColumn()).setFontWeight("bold");
  return sheet;
}

// ---------------------------------------------------------------------------
// Values in cells
// ---------------------------------------------------------------------------
var CELL_LIMIT_ = 49000;

function toCell_(def, column, value) {
  if (value === null || value === undefined) return "";
  var type = def.types[column];
  var text;
  if (type === "bool") text = value ? "TRUE" : "FALSE";
  else if (type === "json") text = JSON.stringify(value);
  else text = String(value);
  if (text.length > CELL_LIMIT_) {
    if (def.name === "audit_logs") text = JSON.stringify({ note: "Too large to keep in one cell." });
    else fail_("22001", 'The value for "' + column.replace(/_/g, " ") + '" is too long to store.');
  }
  if (/^[=+\-@']/.test(text)) text = "'" + text;
  return text;
}

function fromCell_(type, raw, tz) {
  if (raw === "" || raw === null || raw === undefined) return null;
  if (raw instanceof Date) {
    if (type === "date") return Utilities.formatDate(raw, tz, "yyyy-MM-dd");
    if (type === "time") return Utilities.formatDate(raw, tz, "HH:mm:ss");
    return raw.toISOString();
  }
  switch (type) {
    case "bool":
      return raw === true || String(raw).toUpperCase() === "TRUE";
    case "int":
    case "num": {
      var n = Number(raw);
      return isFinite(n) ? n : null;
    }
    case "json":
      try {
        return JSON.parse(String(raw));
      } catch (e) {
        return null;
      }
    default:
      return String(raw);
  }
}

// ---------------------------------------------------------------------------
// Sheet adapter used by Db (15_db.js)
// ---------------------------------------------------------------------------
function sheetAdapter_() {
  var ss = spreadsheet_();
  var tz = ss.getSpreadsheetTimeZone() || "Asia/Manila";
  var sheets = {};
  var headers = {};
  var positions = new Map(); // row object -> sheet row number
  var props = PropertiesService.getScriptProperties();

  function sheetFor(def) {
    if (!sheets[def.name]) {
      var sheet = ss.getSheetByName(def.name) || ensureSheet_(ss, def);
      var lastCol = sheet.getLastColumn();
      var header = lastCol > 0 ? sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(String) : [];
      if (
        def.columnNames.some(function (c) {
          return header.indexOf(c) === -1;
        })
      ) {
        sheet = ensureSheet_(ss, def);
        header = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(String);
      }
      sheets[def.name] = sheet;
      headers[def.name] = header;
    }
    return sheets[def.name];
  }

  function rowValues(def, row) {
    return headers[def.name].map(function (col) {
      return def.types[col] ? toCell_(def, col, row[col]) : "";
    });
  }

  return {
    read: function (name, def) {
      var sheet = sheetFor(def);
      var header = headers[name];
      var last = sheet.getLastRow();
      if (last < 2) return [];
      var values = sheet.getRange(2, 1, last - 1, header.length).getValues();
      var rows = [];
      for (var i = 0; i < values.length; i += 1) {
        var cells = values[i];
        var empty = true;
        for (var k = 0; k < cells.length; k += 1) {
          if (cells[k] !== "" && cells[k] !== null) {
            empty = false;
            break;
          }
        }
        if (empty) continue;
        var row = {};
        def.columnNames.forEach(function (col) {
          var at = header.indexOf(col);
          row[col] = at === -1 ? null : fromCell_(def.types[col], cells[at], tz);
        });
        if (row[def.key] === null) continue;
        positions.set(row, i + 2);
        rows.push(row);
      }
      return rows;
    },

    write: function (name, def, change) {
      var sheet = sheetFor(def);
      var width = headers[name].length;
      var rewrite = change.removedAny || change.changed.length > 40;
      if (rewrite) {
        var all = change.rows.map(function (row) {
          return rowValues(def, row);
        });
        var needed = all.length + 1;
        if (sheet.getMaxRows() < needed) sheet.insertRowsAfter(sheet.getMaxRows(), needed - sheet.getMaxRows());
        var lastRow = sheet.getLastRow();
        if (lastRow > 1) sheet.getRange(2, 1, lastRow - 1, sheet.getMaxColumns()).clearContent();
        if (all.length) {
          var range = sheet.getRange(2, 1, all.length, width);
          range.setNumberFormat("@");
          range.setValues(all);
        }
        change.rows.forEach(function (row, i) {
          positions.set(row, i + 2);
        });
        return;
      }
      change.changed.forEach(function (row) {
        var at = positions.get(row);
        if (!at) fail_("55000", "A record could not be located in the sheet. Please try again.");
        sheet.getRange(at, 1, 1, width).setValues([rowValues(def, row)]);
      });
      if (change.added.length) {
        var start = Math.max(sheet.getLastRow(), 1) + 1;
        var needRows = start + change.added.length - 1;
        if (sheet.getMaxRows() < needRows) sheet.insertRowsAfter(sheet.getMaxRows(), needRows - sheet.getMaxRows());
        var target = sheet.getRange(start, 1, change.added.length, width);
        target.setNumberFormat("@");
        target.setValues(
          change.added.map(function (row) {
            return rowValues(def, row);
          }),
        );
        change.added.forEach(function (row, i) {
          positions.set(row, start + i);
        });
      }
    },

    readCounters: function () {
      try {
        return JSON.parse(props.getProperty("BAYFRONT_COUNTERS") || "{}");
      } catch (e) {
        return {};
      }
    },

    writeCounters: function (counters) {
      props.setProperty("BAYFRONT_COUNTERS", JSON.stringify(counters));
    },

    flush: function () {
      SpreadsheetApp.flush();
    },
  };
}

// ---------------------------------------------------------------------------
// Files in Google Drive
// ---------------------------------------------------------------------------
function driveFiles_() {
  var props = PropertiesService.getScriptProperties();

  function folder(bucket) {
    var key = "BAYFRONT_FOLDER_" + bucket.toUpperCase();
    var id = props.getProperty(key);
    if (id) {
      try {
        return DriveApp.getFolderById(id);
      } catch (e) {
        // Folder deleted; make a new one below.
      }
    }
    var rootKey = "BAYFRONT_FOLDER_ROOT";
    var root = null;
    var rootId = props.getProperty(rootKey);
    if (rootId) {
      try {
        root = DriveApp.getFolderById(rootId);
      } catch (e2) {
        root = null;
      }
    }
    if (!root) {
      root = DriveApp.createFolder("Bayfront Oasis files");
      props.setProperty(rootKey, root.getId());
    }
    var created = root.createFolder(bucket === "media" ? "Website images (public links)" : "Expense documents (private)");
    props.setProperty(key, created.getId());
    return created;
  }

  return {
    folder: folder,
    put: function (bucket, path, base64, contentType, isPublic) {
      var blob = Utilities.newBlob(Utilities.base64Decode(base64), contentType, path.split("/").pop());
      var file = folder(bucket).createFile(blob);
      file.setDescription(bucket + "/" + path);
      var publicUrl = null;
      if (isPublic) {
        try {
          file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
        } catch (e) {
          file.setTrashed(true);
          fail_(
            "42501",
            "Google Drive did not allow a public link for this image. If this is a Google Workspace account, an administrator may need to allow sharing outside the organisation.",
          );
        }
        publicUrl = "https://lh3.googleusercontent.com/d/" + file.getId();
      }
      return { storageId: file.getId(), publicUrl: publicUrl };
    },
    get: function (storageId) {
      var blob = DriveApp.getFileById(storageId).getBlob();
      return { base64: Utilities.base64Encode(blob.getBytes()), contentType: blob.getContentType() };
    },
    remove: function (storageId) {
      DriveApp.getFileById(storageId).setTrashed(true);
    },
  };
}
