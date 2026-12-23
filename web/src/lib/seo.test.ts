import { describe, expect, it } from "vitest";
import { createPageMetadata, serializeJsonLd, siteUrl } from "@/lib/seo";

describe("SEO helpers", () => {
  it("creates no-index metadata for unpublished guide pages", () => {
    const metadata = createPageMetadata({
      title: "Draft guide",
      description: "Unpublished placeholder",
      path: "/guides/template",
      noIndex: true,
    });

    expect(metadata.title).toBe("Draft guide");
    expect(metadata.robots).toMatchObject({ index: false, follow: false });
  });

  it("only creates a canonical URL when a site origin is configured", () => {
    const metadata = createPageMetadata({
      title: "Home",
      description: "CMAT preparation resource",
      path: "/",
    });

    if (siteUrl) {
      expect(metadata.alternates?.canonical).toBe(
        new URL("/", siteUrl).toString(),
      );
    } else {
      expect(metadata.alternates).toBeUndefined();
    }
  });

  it("escapes HTML-sensitive characters before embedding JSON-LD", () => {
    const serialized = serializeJsonLd({
      name: "</script><script>alert(1)</script>",
    });
    expect(serialized).not.toContain("</script>");
    expect(serialized).toContain("\\u003c/script>");
  });
});
