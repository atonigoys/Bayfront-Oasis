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
