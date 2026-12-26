import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

function read(path: string) {
  return readFileSync(fileURLToPath(new URL(path, import.meta.url)), "utf8");
}

const siteChrome = read("../components/look/site-chrome.tsx");
const sideRail = read("../components/look/side-rail.tsx");
const logo = read("../components/look/logo.tsx");
const review = read("../components/exam/attempt-review.tsx");
const problem = read("../components/exam/problem.tsx");
const guidePage = read("../components/guides/guide-page.tsx");
const practiceHub = read("../components/practice/practice-hub.tsx");
const desk = read("../components/desk/desk.tsx");
const homePage = read("../components/home/home-page.tsx");
const notFound = read("../app/not-found.tsx");
const gateway = read("../components/entry/gateway.tsx");

function sampleLinks(source: string) {
  return [...source.matchAll(/<Link\b[^>]*>/g)]
    .map(([tag]) => tag)
    .filter((tag) => /href="\/sample(?:\/resume)?"/.test(tag));
}

describe("route-specific navigation prefetch", () => {
  it("does not prefetch the sample route from unrelated page navigation", () => {
    expect(siteChrome).toContain(
      'current === "tests" || href === "/sample" ? false : undefined',
    );
    expect(sideRail).toContain('href="/sample"');
    expect(sideRail).toContain("prefetch={false}");
    expect(problem).toContain('<Link href="/sample" prefetch={false}>');
    for (const source of [
      sideRail,
      problem,
      guidePage,
      practiceHub,
      desk,
      homePage,
      notFound,
      gateway,
    ]) {
      const links = sampleLinks(source);
      expect(links.length).toBeGreaterThan(0);
      expect(links.every((link) => link.includes("prefetch={false}"))).toBe(
        true,
      );
    }
  });

  it("keeps the focused test route from prefetching unrelated navigation", () => {
    expect(siteChrome).toContain(
      '<Logo prefetch={current === "tests" ? false : undefined} />',
    );
    expect(sideRail).toContain(
      'prefetch={current === "tests" ? false : undefined}',
    );
    expect(logo).toContain("prefetch?: boolean");
    expect(logo).toContain('href="/" prefetch={prefetch}');
    expect(review).toContain('<Link href="/tests" prefetch={false}>');
  });
});
