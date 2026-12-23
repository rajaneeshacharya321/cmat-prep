import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

// BACKEND t51: no server key can reach the browser, and no secret file is
// committed. Static scan only: it reads source text, runs no app code.

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, "..");
const WEB = resolve(SRC, "..");
const REPO = resolve(WEB, "..");

const SECRET_WORDS = /service_role|sb_secret_/i;
// The one file that names them, in order to refuse such a key.
const KEY_REFUSER = /[\\/]lib[\\/]supabase[\\/]public-key\.ts$/;
// Modules that only work on the server (or hold server-only access).
const SERVER_ONLY_IMPORT =
  /^(?:server-only|next\/headers|@\/lib\/supabase\/server|(?:\.{1,2}\/)+(?:supabase\/)?server)$/;
// Environment names a browser bundle may read. Anything else is server-only.
const PUBLIC_ENV = /^(?:NEXT_PUBLIC_[A-Z0-9_]+|NODE_ENV)$/;

function isClientFile(text: string): boolean {
  const head = text
    .replace(/^\uFEFF/, "")
    .replace(/^(?:\s*\/\/[^\n]*\n|\s*\/\*[\s\S]*?\*\/)*/, "")
    .trimStart();
  return /^["']use client["']/.test(head);
}

// Value imports only: `import type` and `export type` are erased at build time.
function importSpecifiers(text: string): string[] {
  const found: string[] = [];
  const withFrom =
    /^\s*(?:import|export)\s+(?!type\b)[^;'"]*?\bfrom\s*["']([^"']+)["']/gm;
  const bare = /^\s*import\s*["']([^"']+)["']/gm;
  for (const re of [withFrom, bare]) {
    let m: RegExpExecArray | null;
    while ((m = re.exec(text))) found.push(m[1]);
  }
  return found;
}

// Problems in one file's own text, whether or not it is a client file.
function envProblems(text: string): string[] {
  const out: string[] = [];
  const named = /process\.env\.([A-Za-z0-9_]+)/g;
  let m: RegExpExecArray | null;
  while ((m = named.exec(text))) {
    if (!PUBLIC_ENV.test(m[1])) out.push(`reads server env ${m[1]}`);
  }
  if (/process\.env\s*\[/.test(text)) out.push("reads env by dynamic key");
  return out;
}

function secretWordProblems(text: string): string[] {
  return SECRET_WORDS.test(text) ? ["contains a server key name"] : [];
}

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) {
      if (name !== "node_modules" && name !== ".next") walk(full, out);
    } else if (/\.(ts|tsx)$/.test(name) && !/\.test\.(ts|tsx)$/.test(name)) {
      out.push(full);
    }
  }
  return out;
}

function resolveImport(from: string, spec: string): string | null {
  let base: string;
  if (spec.startsWith("@/")) base = join(SRC, spec.slice(2));
  else if (spec.startsWith(".")) base = resolve(dirname(from), spec);
  else return null;
  for (const candidate of [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    join(base, "index.ts"),
    join(base, "index.tsx"),
  ]) {
    if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
  }
  return null;
}

type Graph = Map<string, string>; // path -> text
type Resolver = (from: string, spec: string) => string | null;

// Everything a client file pulls in, following value imports inside src/.
function reachableFrom(
  entry: string,
  files: Graph,
  resolver: Resolver,
): string[] {
  const seen = new Set<string>();
  const stack = [entry];
  while (stack.length) {
    const file = stack.pop()!;
    if (seen.has(file)) continue;
    seen.add(file);
    for (const spec of importSpecifiers(files.get(file) ?? "")) {
      const next = resolver(file, spec);
      if (next && files.has(next)) stack.push(next);
    }
  }
  return [...seen];
}

function clientProblems(
  entry: string,
  files: Graph,
  resolver: Resolver = resolveImport,
): string[] {
  const out: string[] = [];
  for (const file of reachableFrom(entry, files, resolver)) {
    const text = files.get(file) ?? "";
    const label = relative(SRC, file).replace(/\\/g, "/");
    for (const spec of importSpecifiers(text)) {
      if (SERVER_ONLY_IMPORT.test(spec)) {
        out.push(`${label} imports server-only "${spec}"`);
      }
    }
    for (const p of envProblems(text)) out.push(`${label} ${p}`);
  }
  return out;
}

function loadSources(): Graph {
  const files: Graph = new Map();
  for (const file of walk(SRC)) files.set(file, readFileSync(file, "utf8"));
  return files;
}

describe("scanner (fixtures)", () => {
  it("spots a client file by its directive, after comments", () => {
    expect(isClientFile('"use client";\nexport const a = 1;')).toBe(true);
    expect(isClientFile("// note\n'use client'\nimport x from 'y'")).toBe(true);
    expect(isClientFile('import x from "y";\n"use client";')).toBe(false);
    expect(isClientFile("export const a = 1;")).toBe(false);
  });

  it("reads value imports and ignores type imports", () => {
    const text = [
      'import { a } from "@/lib/a";',
      'import type { B } from "@/lib/server-b";',
      'export * from "./c";',
      'export type { D } from "./d";',
      'import "./side";',
      "import {",
      "  e,",
      '} from "../e";',
    ].join("\n");
    expect(importSpecifiers(text)).toEqual(
      expect.arrayContaining(["@/lib/a", "./c", "../e", "./side"]),
    );
    expect(importSpecifiers(text)).not.toContain("@/lib/server-b");
    expect(importSpecifiers(text)).not.toContain("./d");
  });

  it("flags server env, allows the public ones", () => {
    expect(envProblems("const k = process.env.NEXT_PUBLIC_X;")).toEqual([]);
    expect(envProblems("if (process.env.NODE_ENV === 'x') {}")).toEqual([]);
    expect(envProblems("const k = process.env.SUPABASE_KEY;")).toHaveLength(1);
    expect(envProblems("const k = process.env[name];")).toHaveLength(1);
  });

  it("flags server key names", () => {
    expect(secretWordProblems("const a = 'sb_secret_abc'")).toHaveLength(1);
    expect(secretWordProblems("SUPABASE_SERVICE_ROLE_KEY")).toHaveLength(1);
    expect(secretWordProblems("const a = 'public'")).toEqual([]);
  });

  it("follows imports from a client file to a server-only module", () => {
    const entry = join(SRC, "fixture", "client.tsx");
    const helper = join(SRC, "fixture", "helper.ts");
    const files: Graph = new Map([
      [entry, '"use client";\nimport { h } from "./helper";'],
      [helper, 'import { cookies } from "next/headers";\nexport const h = 1;'],
    ]);
    const byMap: Resolver = (_from, spec) =>
      spec === "./helper" ? helper : null;
    // Followed through ./helper to next/headers:
    expect(clientProblems(entry, files, byMap)).toEqual([
      'fixture/helper.ts imports server-only "next/headers"',
    ]);
    // The direct import in the entry itself is caught:
    const direct: Graph = new Map([
      [entry, '"use client";\nimport { c } from "next/headers";'],
    ]);
    expect(clientProblems(entry, direct)).toEqual([
      'fixture/client.tsx imports server-only "next/headers"',
    ]);
  });
});

describe("real sources", () => {
  const files = loadSources();

  it("finds the source files (the scan is not empty)", () => {
    expect(files.size).toBeGreaterThan(20);
  });

  it("has no server key name anywhere in src or next.config", () => {
    const bad: string[] = [];
    const all: Array<[string, string]> = [...files.entries()];
    for (const name of [
      "next.config.ts",
      "next.config.mjs",
      "next.config.js",
    ]) {
      const p = join(WEB, name);
      if (existsSync(p)) all.push([p, readFileSync(p, "utf8")]);
    }
    for (const [file, text] of all) {
      if (KEY_REFUSER.test(file)) continue;
      for (const p of secretWordProblems(text)) {
        bad.push(`${relative(WEB, file).replace(/\\/g, "/")}: ${p}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it("keeps server-only modules and server env out of every client file", () => {
    const bad: string[] = [];
    for (const [file, text] of files) {
      if (!isClientFile(text)) continue;
      bad.push(...clientProblems(file, files));
    }
    expect([...new Set(bad)]).toEqual([]);
  });

  it("does not hand server values to the browser through next.config", () => {
    for (const name of [
      "next.config.ts",
      "next.config.mjs",
      "next.config.js",
    ]) {
      const p = join(WEB, name);
      if (!existsSync(p)) continue;
      expect(readFileSync(p, "utf8")).not.toMatch(/^\s*env\s*:/m);
    }
  });
});

describe("secret files", () => {
  it("web/.gitignore ignores env files except the example", () => {
    const text = readFileSync(join(WEB, ".gitignore"), "utf8");
    const lines = text.split(/\r?\n/).map((l) => l.trim());
    expect(lines).toContain(".env*");
    expect(lines).toContain("!.env.example");
  });

  it("no env file is tracked by git", () => {
    let listed: string;
    try {
      listed = execFileSync("git", ["ls-files"], {
        cwd: REPO,
        encoding: "utf8",
        maxBuffer: 64 * 1024 * 1024,
      });
    } catch {
      return; // no git here (for example a source export): nothing to check
    }
    const tracked = listed
      .split(/\r?\n/)
      .filter((p) => /(^|\/)\.env(?!\.example$)/.test(p));
    expect(tracked).toEqual([]);
  });
});
