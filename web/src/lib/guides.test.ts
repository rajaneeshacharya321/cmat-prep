import { existsSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import { guides, isPublished } from "./guides";

const dir = fileURLToPath(new URL("../app/guides", import.meta.url));
const examples = guides.flatMap((guide) =>
  guide.sections.flatMap((section) => section.examples ?? []),
);

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("study guides", () => {
  it("has one page for every guide and no page without one", () => {
    const folders = readdirSync(dir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && entry.name !== "template")
      .map((entry) => entry.name);
    expect(folders.sort()).toEqual(guides.map((guide) => guide.slug).sort());
    for (const folder of folders) {
      expect(existsSync(`${dir}/${folder}/page.tsx`), folder).toBe(true);
    }
  });

  it("names a reviewer and a real date together, or neither", () => {
    for (const { slug, reviewedBy, reviewedOn } of guides) {
      expect(reviewedBy === null, slug).toBe(reviewedOn === null);
      if (reviewedOn) expect(reviewedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });

  it("puts only reviewed guides in the sitemap", async () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://example.test");
    vi.resetModules();
    const { default: sitemap } = await import("../app/sitemap");
    const listed = sitemap().map((entry) => new URL(entry.url).pathname);
    for (const guide of guides) {
      expect(listed.includes(`/guides/${guide.slug}`), guide.slug).toBe(
        isPublished(guide),
      );
    }
  }, 30_000);

  // The answers are worked out again here, so a typing slip cannot go out.
  it("gets the arithmetic in the examples right", () => {
    const expected = [
      `${(15 * 640) / 100}`,
      `${100 - (80 * 90) / 100}%`,
      `${((125 - 100) / 125) * 100}%`,
      `${98 * 47}`,
      `${45 ** 2}`,
      `Rs ${(560 * 3) / 8} and Rs ${(560 * 5) / 8}`,
      `${240 / (120 / 40 + 120 / 60)} km/h`,
      `${(12 * 6) / (12 + 6)} days`,
      `Rs ${(5000 * 8 * 3) / 100}`,
      `Rs ${(5000 * 11 * 11) / 100}`,
      `${27 + 11}`,
      `${Math.hypot(3, 4)} km`,
      `${((300 - 240) / 240) * 100}%`,
      `${((300 - 270) / 300) * 100}%`,
      `${(240 + 300 + 270) / 3}`,
    ];
    expect(examples.map((example) => example.answer)).toEqual(expected);
  });
});
