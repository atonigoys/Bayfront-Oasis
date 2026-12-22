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
