import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const appDir = fileURLToPath(new URL("../app", import.meta.url));

// A copied guide folder that keeps the old path would tell search engines the
// new page is a duplicate of the old one.
const pages = readdirSync(appDir, { recursive: true, encoding: "utf8" })
  .filter((name) => name.endsWith("page.tsx"))
  .map((name) => {
    const folder = relative(appDir, dirname(join(appDir, name)));
    const source = readFileSync(join(appDir, name), "utf8");
    return {
      route: `/${folder.replaceAll("\\", "/")}`,
      path: source.match(/\bpath:\s*"([^"]*)"/)?.[1],
    };
  })
  .filter((page) => page.path !== undefined);

describe("canonical paths", () => {
  it("finds pages that claim one", () => {
    expect(pages.length).toBeGreaterThan(1);
  });

  it("match the folder each page is served from", () => {
    expect(pages.filter((page) => page.path !== page.route)).toEqual([]);
  });
});
