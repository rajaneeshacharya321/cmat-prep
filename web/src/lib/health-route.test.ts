import { afterEach, describe, expect, it, vi } from "vitest";

import * as route from "@/app/api/health/route";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("/api/health", () => {
  it("answers 200 with accounts off when no settings exist", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "");
    const res = route.GET();
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(await res.json()).toEqual({ ok: true, accounts: "off" });
  });

  it("says on with valid settings and leaks neither", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://abcdefgh.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_xyz");
    const res = route.GET();
    const text = JSON.stringify(await res.json());
    expect(JSON.parse(text)).toEqual({ ok: true, accounts: "on" });
    expect(text).not.toContain("sb_publishable_xyz");
    expect(text).not.toContain("abcdefgh");
  });

  it("answers HEAD with an empty, uncached response", async () => {
    const res = route.HEAD();
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(await res.text()).toBe("");
  });

  it("only exports GET and HEAD, so other methods get 405 from Next", () => {
    const methods = ["POST", "PUT", "PATCH", "DELETE"];
    for (const m of methods) {
      expect(Object.keys(route)).not.toContain(m);
    }
    expect(Object.keys(route)).toContain("HEAD");
  });
});
