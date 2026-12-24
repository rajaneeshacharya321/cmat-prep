import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("privacy page", () => {
  it("is listed in the sitemap and names its own address", async () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://example.test");
    vi.resetModules();
    const { default: sitemap } = await import("../app/sitemap");
    const { metadata } = await import("../app/privacy/page");

    expect(sitemap().map((entry) => entry.url)).toContain(
      "https://example.test/privacy",
    );
    expect(metadata.alternates?.canonical).toBe("https://example.test/privacy");
  }, 30_000);
});
