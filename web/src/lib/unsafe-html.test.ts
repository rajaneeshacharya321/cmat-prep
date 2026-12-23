// T-090 (part): the app should not grow ways to run or inject text as code.

import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const src = fileURLToPath(new URL("..", import.meta.url));

const files = readdirSync(src, { recursive: true, encoding: "utf8" })
  .filter((name) => /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name))
  .map((name) => {
    const path = join(src, name);
    return {
      name: relative(src, path).replaceAll("\\", "/"),
      text: readFileSync(path, "utf8"),
    };
  });

const having = (pattern: RegExp) =>
  files.filter((file) => pattern.test(file.text)).map((file) => file.name);

describe("unsafe HTML and script patterns", () => {
  it("reads the source", () => {
    expect(files.length).toBeGreaterThan(50);
  });

  it("never turns text into code or markup", () => {
    expect(having(/\beval\(|new Function\(|\.(inner|outer)HTML\s*=/)).toEqual(
      [],
    );
  });

  // The one use is the JSON-LD block, built from our own constants.
  it("uses dangerouslySetInnerHTML only in the home page", () => {
    expect(having(/dangerouslySetInnerHTML/)).toEqual(["app/page.tsx"]);
  });

  it("gives every new-tab link a rel that cuts the opener", () => {
    const bad = files.flatMap((file) =>
      [...file.text.matchAll(/<(?:a|Link)\b[^>]*target="_blank"[^>]*>/g)]
        .filter((tag) => !/rel="[^"]*(noopener|noreferrer)/.test(tag[0]))
        .map(() => file.name),
    );
    expect(bad).toEqual([]);
  });
});
