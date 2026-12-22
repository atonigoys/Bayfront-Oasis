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
