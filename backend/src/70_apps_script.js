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
