import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

async function getRobots(siteOrigin: string) {
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", siteOrigin);
  vi.resetModules();
  const { default: robots } = await import("../app/robots");
  return robots();
}

describe("robots.txt route", () => {
  it("allows public crawling while disallowing private auth and API paths", async () => {
    const result = await getRobots("https://example.test");

    expect(result.rules).toEqual({
      userAgent: "*",
      allow: "/",
      disallow: ["/auth/", "/api/"],
    });
  });

  it("points crawlers to the sitemap on a configured HTTPS origin", async () => {
    const result = await getRobots("https://cmat.example.test");

    expect(result.sitemap).toBe("https://cmat.example.test/sitemap.xml");
  });

  it("omits the sitemap URL when no site origin is configured", async () => {
    const result = await getRobots("");

    expect(result).not.toHaveProperty("sitemap");
  });

  it("omits the sitemap URL for an unsafe non-local HTTP origin", async () => {
    const result = await getRobots("http://cmat.example.test");

    expect(result).not.toHaveProperty("sitemap");
  });
});
