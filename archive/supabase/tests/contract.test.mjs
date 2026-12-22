// Checks the application code against the database it talks to: every table,
// column and function the dashboard names in a Supabase call must exist, and
// every column it writes must be one that signed-in staff are allowed to write.
//
// This is a static scan (it reads the source text), so it understands the
// common call shapes rather than every possible one. Anything it cannot read
// with confidence is skipped, not guessed.

import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { createDatabase } from "./database.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const srcDir = join(root, "src");

function sourceFiles(dir) {
  const found = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) found.push(...sourceFiles(path));
    else if (/\.(ts|tsx)$/.test(name) && !/\.test\.ts$/.test(name)) found.push(path);
  }
  return found;
}

/** Returns the text between the bracket at `open` and its matching close, skipping strings. */
function balanced(text, open) {
  const pairs = { "(": ")", "{": "}", "[": "]" };
  const close = pairs[text[open]];
  let depth = 0;
  let quote = null;
  for (let i = open; i < text.length; i += 1) {
    const ch = text[i];
    if (quote) {
      if (ch === "\\") i += 1;
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === "`") quote = ch;
    else if (ch === text[open]) depth += 1;
    else if (ch === close) {
      depth -= 1;
      if (depth === 0) return text.slice(open + 1, i);
    }
  }
  return null;
}

/** Top-level keys of an object literal body, e.g. `a: 1, b, "c": x` → [a, b, c]. Null if it has a spread. */
function objectKeys(body) {
  const keys = [];
  let depth = 0;
  let quote = null;
  let token = "";
  let atKey = true;
  for (let i = 0; i < body.length; i += 1) {
    const ch = body[i];
    if (quote) {
      if (ch === "\\") i += 1;
      else if (ch === quote) quote = null;
      else if (atKey && depth === 0) token += ch;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === "`") {
      quote = ch;
      continue;
    }
    if (ch === "(" || ch === "{" || ch === "[") depth += 1;
    else if (ch === ")" || ch === "}" || ch === "]") depth -= 1;
    else if (depth === 0 && ch === ",") {
      if (atKey && token.trim()) keys.push(token.trim());
      token = "";
      atKey = true;
    } else if (depth === 0 && ch === ":" && atKey) {
      keys.push(token.trim());
      token = "";
      atKey = false;
    } else if (atKey && depth === 0) token += ch;
  }
  if (atKey && token.trim()) keys.push(token.trim());
  if (keys.some((k) => k.startsWith("..."))) return null;
  return keys.filter((k) => /^[A-Za-z_][A-Za-z0-9_]*$/.test(k));
}

/** Splits a PostgREST select string at top-level commas. */
function splitSelect(select) {
  const parts = [];
  let depth = 0;
  let token = "";
  for (const ch of select) {
    if (ch === "(") depth += 1;
    if (ch === ")") depth -= 1;
    if (ch === "," && depth === 0) {
      parts.push(token.trim());
      token = "";
    } else token += ch;
  }
  if (token.trim()) parts.push(token.trim());
  return parts;
}

const calls = { rpc: [], from: [] };

for (const file of sourceFiles(srcDir)) {
  const text = readFileSync(file, "utf8");
  const where = relative(root, file).replaceAll("\\", "/");
  const lineOf = (index) => text.slice(0, index).split("\n").length;

  for (const match of text.matchAll(/\.rpc\(\s*["'`]([a-z_]+)["'`]\s*(,\s*\{)?/g)) {
    const at = `${where}:${lineOf(match.index)}`;
    let args = [];
    if (match[2]) {
      const body = balanced(text, match.index + match[0].length - 1);
      args = body === null ? null : objectKeys(body);
    }
    calls.rpc.push({ at, name: match[1], args });
  }

  for (const match of text.matchAll(/(storage\s*)?\.from\(\s*["'`]([a-z_]+)["'`]\s*\)/g)) {
    if (match[1]) continue; // storage buckets, not tables
    const at = `${where}:${lineOf(match.index)}`;
    // The rest of the statement: up to the first semicolon outside brackets.
    let end = match.index + match[0].length;
    let depth = 0;
    let quote = null;
    for (; end < text.length; end += 1) {
      const ch = text[end];
      if (quote) {
        if (ch === "\\") end += 1;
        else if (ch === quote) quote = null;
        continue;
      }
      if (ch === '"' || ch === "'" || ch === "`") quote = ch;
      else if (ch === "(" || ch === "{" || ch === "[") depth += 1;
      else if (ch === ")" || ch === "}" || ch === "]") {
        depth -= 1;
        if (depth < 0) break;
      } else if (ch === ";" && depth === 0) break;
    }
    const chain = text.slice(match.index + match[0].length, end);
    const entry = { at, table: match[2], selects: [], filters: [], writes: [] };

    for (const sel of chain.matchAll(/\.select\(\s*(["'`])([^"'`$]*)\1/g)) entry.selects.push(sel[2]);
    for (const f of chain.matchAll(/\.(eq|neq|gt|gte|lt|lte|like|ilike|is|in|contains|order)\(\s*["'`]([A-Za-z_][A-Za-z0-9_]*)["'`]/g)) {
      entry.filters.push({ op: f[1], column: f[2] });
    }
    for (const w of chain.matchAll(/\.(insert|update|upsert)\(\s*(\[\s*)?\{/g)) {
      const body = balanced(chain, w.index + w[0].length - 1);
      const keys = body === null ? null : objectKeys(body);
      if (keys) entry.writes.push({ op: w[1], keys });
    }
    calls.from.push(entry);
  }
}

let db;
const catalog = { functions: new Map(), tables: new Map(), foreignKeys: [] };

beforeAll(async () => {
  db = await createDatabase();

  const functions = await db.query(`
    select p.proname as name, coalesce(p.proargnames, '{}') as args, p.pronargs as total, p.pronargdefaults as defaults,
           has_function_privilege('authenticated', p.oid, 'execute') as authenticated,
           has_function_privilege('anon', p.oid, 'execute') as anon
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'`);
  for (const fn of functions.rows) catalog.functions.set(fn.name, fn);

  const columns = await db.query(`
    select c.table_name as "table", c.column_name as "column",
           has_column_privilege('authenticated', 'public.' || c.table_name, c.column_name, 'insert') as can_insert,
           has_column_privilege('authenticated', 'public.' || c.table_name, c.column_name, 'update') as can_update,
           has_column_privilege('authenticated', 'public.' || c.table_name, c.column_name, 'select') as can_select
      from information_schema.columns c where c.table_schema = 'public'`);
  for (const row of columns.rows) {
    if (!catalog.tables.has(row.table)) catalog.tables.set(row.table, new Map());
    catalog.tables.get(row.table).set(row.column, row);
  }

  const fks = await db.query(`
    select cl.relname as "from", a.attname as "column", cf.relname as "to"
      from pg_constraint co
      join pg_class cl on cl.oid = co.conrelid
      join pg_class cf on cf.oid = co.confrelid
      join pg_namespace n on n.oid = cl.relnamespace
      join pg_attribute a on a.attrelid = co.conrelid and a.attnum = any (co.conkey)
     where co.contype = 'f' and n.nspname = 'public'`);
  catalog.foreignKeys = fks.rows;
}, 120_000);

describe("application code matches the database", () => {
  it("found the calls to check", () => {
    expect(calls.rpc.length).toBeGreaterThan(5);
    expect(calls.from.length).toBeGreaterThan(10);
  });

  it("calls only functions that exist, with the right argument names", () => {
    const problems = [];
    for (const call of calls.rpc) {
      const fn = catalog.functions.get(call.name);
      if (!fn) {
        problems.push(`${call.at}  rpc("${call.name}") — no such function`);
        continue;
      }
      if (!fn.authenticated && !fn.anon) problems.push(`${call.at}  rpc("${call.name}") — not callable through the API`);
      if (call.args === null) continue;
      const known = fn.args.slice(0, fn.total);
      for (const arg of call.args) {
        if (!known.includes(arg)) problems.push(`${call.at}  rpc("${call.name}") — unknown argument "${arg}" (expects ${known.join(", ") || "none"})`);
      }
      const required = known.slice(0, fn.total - fn.defaults);
      for (const arg of required) {
        if (!call.args.includes(arg)) problems.push(`${call.at}  rpc("${call.name}") — missing argument "${arg}"`);
      }
    }
    expect(problems, problems.join("\n")).toEqual([]);
  });

  it("reads only tables and columns that exist", () => {
    const problems = [];
    const hasColumn = (table, column) => catalog.tables.get(table)?.has(column);
    const related = (table, name) =>
      catalog.foreignKeys.some((fk) => (fk.from === table && fk.to === name) || (fk.to === table && fk.from === name));

    function checkSelect(table, select, at) {
      for (const part of splitSelect(select)) {
        if (part === "*" || part === "") continue;
        const embed = part.match(/^(?:([A-Za-z_][A-Za-z0-9_]*):)?([A-Za-z_][A-Za-z0-9_]*)(?:!([A-Za-z_][A-Za-z0-9_]*))?(?:!inner|!left)?\((.*)\)$/s);
        if (embed) {
          const [, , target, hint, inner] = embed;
          if (!catalog.tables.has(target)) {
            problems.push(`${at}  select on ${table}: embedded "${target}" is not a table`);
            continue;
          }
          if (!related(table, target)) problems.push(`${at}  select on ${table}: no foreign key links it to "${target}"`);
          if (hint && hint !== "inner" && hint !== "left" && !hasColumn(table, hint) && !hasColumn(target, hint) && !/_fkey$/.test(hint)) {
            problems.push(`${at}  select on ${table}: hint "${hint}" is not a column of ${table} or ${target}`);
          }
          checkSelect(target, inner, at);
          continue;
        }
        const column = part.match(/^(?:[A-Za-z_][A-Za-z0-9_]*:)?([A-Za-z_][A-Za-z0-9_]*)(?:::[a-z]+)?$/);
        if (!column) continue; // aggregates, JSON paths and other shapes are not checked
        if (!hasColumn(table, column[1])) problems.push(`${at}  select on ${table}: no column "${column[1]}"`);
      }
    }

    for (const call of calls.from) {
      if (!catalog.tables.has(call.table)) {
        problems.push(`${call.at}  from("${call.table}") — no such table or view`);
        continue;
      }
      for (const select of call.selects) checkSelect(call.table, select, call.at);
      for (const filter of call.filters) {
        if (!hasColumn(call.table, filter.column)) problems.push(`${call.at}  ${filter.op}("${filter.column}") — no such column on ${call.table}`);
      }
    }
    expect(problems, problems.join("\n")).toEqual([]);
  });

  it("writes only columns that signed-in staff are allowed to write", () => {
    const problems = [];
    for (const call of calls.from) {
      const columns = catalog.tables.get(call.table);
      if (!columns) continue;
      for (const write of call.writes) {
        for (const key of write.keys) {
          const column = columns.get(key);
          if (!column) {
            problems.push(`${call.at}  ${write.op} on ${call.table}: no column "${key}"`);
            continue;
          }
          if ((write.op === "insert" || write.op === "upsert") && !column.can_insert) {
            problems.push(`${call.at}  ${write.op} on ${call.table}: "${key}" cannot be inserted by staff`);
          }
          if ((write.op === "update" || write.op === "upsert") && !column.can_update) {
            problems.push(`${call.at}  ${write.op} on ${call.table}: "${key}" cannot be updated by staff`);
          }
        }
      }
    }
    expect(problems, problems.join("\n")).toEqual([]);
  });
});
