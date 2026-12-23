// T-028 (part): no page or component ships with filler or to-do text.
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const src = fileURLToPath(new URL("..", import.meta.url));
const FILLER = /lorem ipsum|\bTODO\b|\bTBD\b|\bFIXME\b|coming soon/i;

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sources(path);
    return path.endsWith(".tsx") && !path.endsWith(".test.tsx") ? [path] : [];
  });
}

describe("placeholder text", () => {
  const files = ["app", "components"].flatMap((dir) => sources(join(src, dir)));

  it("finds the pages to check", () => {
    expect(files.length).toBeGreaterThan(5);
  });

  it("has none in pages or components", () => {
    const found = files.flatMap((file) =>
      readFileSync(file, "utf8")
        .split("\n")
        .flatMap((line, i) =>
          FILLER.test(line)
            ? [`${relative(src, file)}:${i + 1}: ${line.trim()}`]
            : [],
        ),
    );
    expect(found).toEqual([]);
  });
});
