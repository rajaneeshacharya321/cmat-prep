import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { securityHeaders } from "@/lib/security-headers";

const value = (key: string) =>
  securityHeaders.find((h) => h.key === key)?.value;

describe("securityHeaders", () => {
  it("sets the basic headers", () => {
    expect(value("X-Content-Type-Options")).toBe("nosniff");
    expect(value("Referrer-Policy")).toBe("strict-origin-when-cross-origin");
    expect(value("X-Frame-Options")).toBe("DENY");
  });

  it("blocks framing, plugins and a moved base address in the CSP", () => {
    expect(value("Content-Security-Policy")).toBe(
      "frame-ancestors 'none'; base-uri 'self'; object-src 'none'",
    );
  });

  it("has no script-src or style-src policy (later step)", () => {
    const csp = value("Content-Security-Policy") ?? "";
    expect(csp).not.toMatch(/script-src|style-src|default-src/);
  });

  it("has each header once", () => {
    expect(value("Strict-Transport-Security")).toBe("max-age=63072000");
    const keys = securityHeaders.map((h) => h.key);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("disables unused browser capabilities", () => {
    expect(value("Permissions-Policy")).toBe(
      "camera=(), microphone=(), geolocation=()",
    );
  });

  it("applies security headers globally and keeps the service worker uncached", () => {
    const config = readFileSync(
      new URL("../../next.config.ts", import.meta.url),
      "utf8",
    );

    expect(config).toMatch(/source: "\/:path\*", headers: securityHeaders/);
    expect(config).toMatch(
      /source: "\/sw\.js",\s*headers: \[\{ key: "Cache-Control", value: "no-cache" \}\]/,
    );
  });
});
