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
