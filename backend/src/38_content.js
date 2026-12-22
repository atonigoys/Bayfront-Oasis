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
