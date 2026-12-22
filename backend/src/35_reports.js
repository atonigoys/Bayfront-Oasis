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
