import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";

import { describe, expect, it } from "vitest";

const src = join(__dirname, "..");

// Value imports only: "import type" costs nothing, and import() loads later.
const STATIC_IMPORT =
  /^(?:import|export)\s+(?!type\b)(?:[^;"]*?\sfrom\s+)?"([^"]+)"/gm;

function resolve(from: string, name: string): string | null {
  if (!name.startsWith("@/") && !name.startsWith(".")) return null;
  const base = name.startsWith("@/")
    ? join(src, name.slice(2))
    : join(dirname(from), name);
  const found = ["", ".ts", ".tsx", "/index.ts", "/index.tsx"]
    .map((end) => base + end)
    .find((path) => existsSync(path) && statSync(path).isFile());
  return found ?? null;
}

// Each of these costs tens of kilobytes on a phone (docs/T-171.md).
const HEAVY = /^(zod|@supabase\/)/;

describe("what client components pull into the browser", () => {
  it("has no validation or database library in a first load", () => {
    const queue = readdirSync(src, { recursive: true, encoding: "utf8" })
      .filter((file) => /\.tsx?$/.test(file) && !/\.test\./.test(file))
      .map((file) => join(src, file))
      .filter((file) => /^"use client";/m.test(readFileSync(file, "utf8")));
    expect(queue.length).toBeGreaterThan(5);

    const seen = new Set(queue);
    const offenders: string[] = [];
    for (let i = 0; i < queue.length; i += 1) {
      const file = queue[i];
      for (const [, name] of readFileSync(file, "utf8").matchAll(
        STATIC_IMPORT,
      )) {
        if (HEAVY.test(name)) {
          offenders.push(`${relative(src, file)} imports ${name}`);
        }
        const next = resolve(file, name);
        if (next && !seen.has(next)) {
          seen.add(next);
          queue.push(next);
        }
      }
    }
    expect(offenders).toEqual([]);
    // Reads most of src: on a busy PC it has passed the default 5 s.
  }, 30_000);
});
