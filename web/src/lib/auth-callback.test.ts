import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { GET } from "@/app/auth/callback/route";
import { redirectTarget } from "@/lib/supabase/config";

const exchange = vi.fn();

vi.mock("@/lib/supabase/server", () => ({
  createServerAuthClient: async () => ({
    auth: { exchangeCodeForSession: exchange },
  }),
}));

const ORIGIN = "https://cmat.example";

function call(query: string) {
  return GET(new NextRequest(`${ORIGIN}/auth/callback?${query}`));
}

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://project.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "publishable-key");
  exchange.mockReset();
  exchange.mockResolvedValue({ error: null });
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("GET /auth/callback", () => {
  it("is never cached, signed in or refused", async () => {
    for (const query of ["code=abc", "next=%2Fsample"]) {
      const res = await call(query);
      expect(res.headers.get("cache-control")).toBe("private, no-store");
    }
  });

  it("sends a signed-in student to the path they asked for", async () => {
    const res = await call("code=abc&next=%2Fsample%3Fx%3D1");
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe(`${ORIGIN}/sample?x=1`);
    expect(exchange).toHaveBeenCalledWith("abc");
  });

  it("goes to the dashboard when there is no next", async () => {
    const res = await call("code=abc");
    expect(res.headers.get("location")).toBe(`${ORIGIN}/dashboard`);
  });

  it("never redirects to another site, whatever next says", async () => {
    const attacks = [
      "https://evil.example",
      "//evil.example",
      "/\\evil.example",
      "/%5Cevil.example",
      "/%2Fevil.example",
      "/%252Fevil.example",
      "/%09/evil.example",
      "/\t/evil.example",
      "/\n/evil.example",
      "javascript:alert(1)",
    ];
    for (const attack of attacks) {
      const res = await call(`code=abc&next=${encodeURIComponent(attack)}`);
      const location = res.headers.get("location") ?? "";
      expect(new URL(location).origin, attack).toBe(ORIGIN);
      expect(location, attack).toBe(`${ORIGIN}/dashboard`);
    }
  });

  it("goes back to sign-in when the code is refused", async () => {
    exchange.mockResolvedValue({ error: { message: "bad code" } });
    const res = await call("code=abc&next=%2Fsample");
    expect(res.headers.get("location")).toBe(
      `${ORIGIN}/sign-in?error=callback&next=%2Fsample`,
    );
  });

  it("keeps no other site's address for the next try", async () => {
    const res = await call("next=%2F%2Fevil.example");
    expect(res.headers.get("location")).toBe(
      `${ORIGIN}/sign-in?error=callback&next=%2Fdashboard`,
    );
  });

  it("goes back to sign-in without a code and does not call Supabase", async () => {
    const res = await call("next=%2Fsample");
    expect(res.headers.get("location")).toBe(
      `${ORIGIN}/sign-in?error=callback&next=%2Fsample`,
    );
    expect(exchange).not.toHaveBeenCalled();
  });

  it("goes back to sign-in with no keys (accounts off)", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    const res = await call("code=abc");
    expect(res.headers.get("location")).toBe(
      `${ORIGIN}/sign-in?error=callback`,
    );
    expect(exchange).not.toHaveBeenCalled();
  });
});

describe("redirectTarget", () => {
  it("resolves a good path against the origin", () => {
    expect(redirectTarget("/sample?x=1", ORIGIN).href).toBe(
      `${ORIGIN}/sample?x=1`,
    );
  });

  it("falls back to the dashboard for a bad value", () => {
    expect(redirectTarget("//evil.example", ORIGIN).href).toBe(
      `${ORIGIN}/dashboard`,
    );
    expect(redirectTarget(null, ORIGIN).href).toBe(`${ORIGIN}/dashboard`);
  });
});
