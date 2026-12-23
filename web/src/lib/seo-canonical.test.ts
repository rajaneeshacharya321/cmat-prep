import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";

const source = (file: string) =>
  readFileSync(new URL(`../app/${file}`, import.meta.url), "utf8");

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

async function metadataFor(path?: string) {
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://example.test");
  vi.resetModules();
  const { createPageMetadata } = await import("@/lib/seo");
  return createPageMetadata({ title: "t", description: "d", path });
}

describe("canonical URLs", () => {
  it("claims no address when there is no path", async () => {
    const metadata = await metadataFor();
    expect(metadata.alternates).toBeUndefined();
    expect(metadata.openGraph).not.toHaveProperty("url");
  });

  it("claims the page's own address when there is one", async () => {
    const metadata = await metadataFor("/");
    expect(metadata.alternates?.canonical).toBe("https://example.test/");
  });

  // Pages inherit the layout's metadata, so a path there would mark every page
  // without its own canonical as a copy of the home page.
  it("is set by the home page, not by the root layout", () => {
    expect(source("layout.tsx")).not.toMatch(/\bpath:/);
    expect(source("page.tsx")).toMatch(/\bpath: "\/"/);
  });
});
