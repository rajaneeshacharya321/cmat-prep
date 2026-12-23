import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

const src = join(__dirname, "..");

// Every "cmat-..." or "cmat:..." constant declared outside the tests.
const declared = readdirSync(src, { recursive: true, encoding: "utf8" })
  .filter((file) => /\.tsx?$/.test(file) && !file.includes(".test."))
  .flatMap((file) => {
    const text = readFileSync(join(src, file), "utf8");
    return Array.from(
      text.matchAll(/const \w*(?:KEY|EVENT)\s*=\s*"(cmat[-:][\w:-]+)"/g),
      (match) => match[1],
    );
  });

describe("browser storage keys", () => {
  it("never gives two things the same name", () => {
    expect(declared.length).toBeGreaterThan(5);
    expect(declared.filter((key, i) => declared.indexOf(key) !== i)).toEqual(
      [],
    );
  });
});
