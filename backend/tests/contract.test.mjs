// Checks the website's code against the backend it talks to: every table,
// column, join and server function named in a data call must exist, and every
// column the website writes must be one the backend lets it write.
//
// This is a static scan (it reads the source text), so it understands the
// common call shapes rather than every possible one. Anything it cannot read
// with confidence is skipped, not guessed.

import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { createBackend } from "../local/runtime.mjs";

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

const backend = createBackend();
const ctx = backend.context;

/** Runs a backend check and returns its message, or null when it passes. */
function problem(fn) {
  try {
    fn();
    return null;
  } catch (e) {
    return e.message;
  }
}

/** Parameter names a server function reads (a.p_…), from its source. */
function rpcParams(name) {
  const source = String(ctx.RPC_[name].run);
  return [...new Set([...source.matchAll(/\ba\.(p_[a-z_]+)/g)].map((m) => m[1]))];
}

describe("website code matches the backend", () => {
  it("found the calls to check", () => {
    expect(calls.rpc.length).toBeGreaterThan(5);
    expect(calls.from.length).toBeGreaterThan(10);
  });

  it("calls only server functions that exist, with argument names they read", () => {
    const problems = [];
    for (const call of calls.rpc) {
      if (!Object.prototype.hasOwnProperty.call(ctx.RPC_, call.name)) {
        problems.push(`${call.at}  rpc("${call.name}") — no such function`);
        continue;
      }
      if (call.args === null) continue;
      const known = rpcParams(call.name);
      for (const arg of call.args) {
        if (!known.includes(arg)) problems.push(`${call.at}  rpc("${call.name}") — unknown argument "${arg}" (reads ${known.join(", ") || "none"})`);
      }
    }
    expect(problems, problems.join("\n")).toEqual([]);
  });

  it("reads only tables, columns and joins that exist", () => {
    const problems = [];
    for (const call of calls.from) {
      const missing = problem(() => ctx.table_(call.table));
      if (missing) {
        problems.push(`${call.at}  from("${call.table}") — ${missing}`);
        continue;
      }
      const def = ctx.table_(call.table);
      for (const select of call.selects) {
        const p = problem(() => ctx.checkSelect_(def, ctx.parseSelect_(select), null));
        if (p) problems.push(`${call.at}  select on ${call.table}: ${p}`);
      }
      for (const filter of call.filters) {
        const p = problem(() => ctx.typeOfPath_(def, ctx.columnPath_(filter.column)));
        if (p) problems.push(`${call.at}  ${filter.op}("${filter.column}") on ${call.table}: ${p}`);
      }
    }
    expect(problems, problems.join("\n")).toEqual([]);
  });

  it("writes only columns the backend lets the website write", () => {
    const problems = [];
    for (const call of calls.from) {
      const def = problem(() => ctx.table_(call.table)) ? null : ctx.table_(call.table);
      if (!def) continue;
      for (const write of call.writes) {
        const values = Object.fromEntries(write.keys.map((k) => [k, null]));
        const kinds = write.op === "upsert" ? ["insert", "update"] : [write.op];
        for (const kind of kinds) {
          const p = problem(() => ctx.checkColumns_(def, ctx.writeRule_(def, kind), values));
          if (p) problems.push(`${call.at}  ${write.op} on ${call.table}: ${p}`);
        }
      }
    }
    expect(problems, problems.join("\n")).toEqual([]);
  });
});