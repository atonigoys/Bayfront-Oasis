/**
 * Runs the Apps Script backend (backend/src/*.js) inside Node.
 *
 * The same source files that are pasted into Apps Script are loaded into one
 * shared scope, with LOCAL_PLATFORM standing in for Google's services:
 * the spreadsheet becomes a JSON file (or memory, for tests) and Drive becomes
 * a local folder. Used by the dev server (/api) and by the tests.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
export const SOURCE_DIR = path.resolve(here, "../src");

export function sourceFiles() {
  return fs
    .readdirSync(SOURCE_DIR)
    .filter((f) => f.endsWith(".js"))
    .sort()
    .map((f) => path.join(SOURCE_DIR, f));
}

function jsonStore(file) {
  let state = { tables: {}, counters: {} };
  if (file && fs.existsSync(file)) {
    state = JSON.parse(fs.readFileSync(file, "utf8"));
    state.tables ??= {};
    state.counters ??= {};
  }
  const save = () => {
    if (!file) return;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(state));
    fs.renameSync(tmp, file);
  };
  return {
    state,
    adapter: () => ({
      read: (name) => structuredClone(state.tables[name] ?? []),
      write: (name, _def, change) => {
        state.tables[name] = structuredClone(change.rows);
      },
      readCounters: () => structuredClone(state.counters),
      writeCounters: (counters) => {
        state.counters = structuredClone(counters);
      },
      flush: save,
    }),
  };
}

function localFiles(dir) {
  const stored = new Map(); // in-memory, when no folder is given
  return {
    put(bucket, filePath, base64, contentType, isPublic) {
      const id = `${bucket}-${crypto.randomUUID()}`;
      const bytes = Buffer.from(base64, "base64");
      if (dir) {
        fs.mkdirSync(path.join(dir, bucket), { recursive: true });
        fs.writeFileSync(path.join(dir, bucket, id), bytes);
        fs.writeFileSync(path.join(dir, bucket, `${id}.type`), contentType);
      } else stored.set(id, { bytes, contentType });
      return { storageId: id, publicUrl: isPublic ? `/api/files/${id}` : null };
    },
    get(id) {
      if (!dir) {
        const f = stored.get(id);
        if (!f) throw new Error("missing file");
        return { base64: f.bytes.toString("base64"), contentType: f.contentType };
      }
      const bucket = id.split("-")[0];
      return {
        base64: fs.readFileSync(path.join(dir, bucket, id)).toString("base64"),
        contentType: fs.readFileSync(path.join(dir, bucket, `${id}.type`), "utf8"),
      };
    },
    remove(id) {
      if (!dir) return void stored.delete(id);
      const bucket = id.split("-")[0];
      fs.rmSync(path.join(dir, bucket, id), { force: true });
      fs.rmSync(path.join(dir, bucket, `${id}.type`), { force: true });
    },
  };
}

/**
 * @param {object} [options]
 * @param {string} [options.dataDir]  folder for db.json, secrets and files; omit to keep everything in memory
 * @param {() => Date} [options.now]  clock override, for tests
 */
export function createBackend(options = {}) {
  const dataDir = options.dataDir ? path.resolve(options.dataDir) : null;
  const store = jsonStore(dataDir ? path.join(dataDir, "db.json") : null);
  const files = localFiles(dataDir ? path.join(dataDir, "files") : null);
  const secretsFile = dataDir ? path.join(dataDir, "secrets.json") : null;
  const secrets = secretsFile && fs.existsSync(secretsFile) ? JSON.parse(fs.readFileSync(secretsFile, "utf8")) : {};
  const cache = new Map();

  const LOCAL_PLATFORM = {
    kind: "local",
    uuid: () => crypto.randomUUID(),
    now: () => (options.now ? options.now() : new Date()),
    sha256Hex: (text) => crypto.createHash("sha256").update(text, "utf8").digest("hex"),
    hmac: (key, message) => Array.from(crypto.createHmac("sha256", Buffer.from(key)).update(Buffer.from(message)).digest()),
    pbkdf2: (key, saltHex, iterations) =>
      crypto.pbkdf2Sync(Buffer.from(key), Buffer.from(saltHex, "utf8"), iterations, 32, "sha256").toString("hex"),
    utf8Bytes: (text) => Array.from(Buffer.from(text, "utf8")),
    randomHex: (bytes) => crypto.randomBytes(bytes).toString("hex"),
    withLock: (fn) => fn(),
    cacheGet: (key) => {
      const hit = cache.get(key);
      if (!hit) return null;
      if (hit.expires <= Date.now()) {
        cache.delete(key);
        return null;
      }
      return hit.value;
    },
    cachePut: (key, value, seconds) => cache.set(key, { value, expires: Date.now() + seconds * 1000 }),
    cacheRemove: (key) => cache.delete(key),
    secret: (name) => {
      if (!secrets[name]) {
        secrets[name] = crypto.randomBytes(32).toString("hex");
        if (secretsFile) {
          fs.mkdirSync(path.dirname(secretsFile), { recursive: true });
          fs.writeFileSync(secretsFile, JSON.stringify(secrets, null, 2));
        }
      }
      return secrets[name];
    },
    adapter: store.adapter,
    files: () => files,
  };

  const context = vm.createContext({ LOCAL_PLATFORM, console, Map, structuredClone });
  for (const file of sourceFiles()) {
    vm.runInContext(fs.readFileSync(file, "utf8"), context, { filename: file });
  }
  // Seed the starting content once, as setup() does in Apps Script.
  vm.runInContext(
    `(function () {
      var db = new Db(platform_().adapter(), { user: null, isStaff: true, isAdmin: true, system: true });
      seedStartingContent_(db);
      if (db.isDirty()) db.commit();
    })();`,
    context,
  );

  return {
    /** Handles one API request object; returns a plain JSON-safe answer. */
    handle(request) {
      return JSON.parse(JSON.stringify(context.handleRequest_(JSON.parse(JSON.stringify(request)))));
    },
    /** Reads a stored file for /api/files/<id>. Only public (media) files are served this way. */
    publicFile(id) {
      if (!/^media-[0-9a-f-]{36}$/.test(id)) return null;
      try {
        const f = files.get(id);
        return { bytes: Buffer.from(f.base64, "base64"), contentType: f.contentType };
      } catch {
        return null;
      }
    },
    /** Direct access to the stored tables, for tests. */
    tables: () => store.state.tables,
    context,
  };
}
