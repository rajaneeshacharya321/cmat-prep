import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

function source(path: string) {
  return readFileSync(fileURLToPath(new URL(path, import.meta.url)), "utf8");
}

const pageChrome = source("../components/look/site-chrome.tsx");
const testChrome = source("../components/look/test-site-chrome.tsx");
const sampleTest = source("../components/test/sample-test.tsx");

describe("site chrome client boundary", () => {
  it("keeps ordinary page chrome as a server component", () => {
    expect(pageChrome).not.toMatch(/^\s*["']use client["']/);
    expect(pageChrome).not.toMatch(/use(?:Effect|State|Callback|Memo)\s*\(/);
    expect(pageChrome).toContain(
      '<SideRail current={current} mode="page" open />',
    );
  });

  it("keeps the interactive test menu in its own client component", () => {
    expect(testChrome).toMatch(/^\s*["']use client["']/);
    expect(testChrome).toContain("aria-expanded={open}");
    expect(testChrome).toContain('aria-controls="site-rail"');
    expect(testChrome).toContain('if (event.key === "Escape") setOpen(false);');
  });

  it("uses the interactive chrome only around the sample test", () => {
    expect(sampleTest).toContain('<SiteChrome current="sample" />');
    expect(sampleTest).toContain('<TestSiteChrome current="sample">');
    expect(sampleTest).toContain("</TestSiteChrome>");
  });
});
