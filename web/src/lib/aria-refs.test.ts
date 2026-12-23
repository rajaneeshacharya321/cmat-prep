// A screen reader reads nothing when aria-labelledby and friends point at an id
// that is not there. Only ids written as plain text are checked.

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const src = fileURLToPath(new URL("..", import.meta.url));
const sources = readdirSync(src, { recursive: true, encoding: "utf8" })
  .filter((name) => name.endsWith(".tsx") && !name.endsWith(".test.tsx"))
  .map((name) => readFileSync(join(src, name), "utf8"));

const ids = new Set(
  sources.flatMap((text) =>
    [...text.matchAll(/\bid="([^"]+)"/g)].map((match) => match[1]),
  ),
);

const refs = sources.flatMap((text) =>
  [
    ...text.matchAll(
      /\b(?:aria-labelledby|aria-describedby|aria-controls|htmlFor)="([^"]+)"/g,
    ),
  ].flatMap((match) => match[1].split(/\s+/)),
);

describe("aria and label references", () => {
  it("finds references to check", () => {
    expect(refs.length).toBeGreaterThan(0);
  });

  it("all point at an id that exists", () => {
    expect(refs.filter((ref) => !ids.has(ref))).toEqual([]);
  });
});
