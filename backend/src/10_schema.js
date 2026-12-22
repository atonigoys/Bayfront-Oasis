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
