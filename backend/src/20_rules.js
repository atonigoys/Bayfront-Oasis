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
