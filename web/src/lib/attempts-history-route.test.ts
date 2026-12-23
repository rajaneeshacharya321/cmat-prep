// @vitest-environment node
// GET /api/attempts/history: the route end to end with a stand-in for the
// Supabase server client, so the 503, 401, 400 and 429 answers and the headers
// are the ones a browser would see.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.fn();
vi.mock("@/lib/supabase/server", () => ({
  createServerAuthClient: async () => ({ rpc }),
}));

import * as route from "@/app/api/attempts/history/route";

// The limiter counts per address and lives as long as this file, so each test
// uses its own.
let counter = 0;
const ip = () => `10.1.0.${++counter}`;

function get(query: string, address = ip()): Request {
  return new Request(`http://localhost/api/attempts/history${query}`, {
    headers: { "x-forwarded-for": address },
  });
}

const settings = () => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://abcdefgh.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_xyz");
};

beforeEach(() => {
  rpc.mockReset();
});
afterEach(() => {
  vi.unstubAllEnvs();
});

describe("GET /api/attempts/history", () => {
  it("answers 503 accounts_off without keys, uncached", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "");
    const res = await route.GET(get(""));
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "accounts_off" });
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(rpc).not.toHaveBeenCalled();
  });

  it("answers 200 with the page, uncached, and passes the query on", async () => {
    settings();
    rpc.mockResolvedValue({ data: { items: [], next: null }, error: null });
    const res = await route.GET(
      get("?limit=5&before=2026-12-06T10:00:00.123456Z"),
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ items: [], next: null });
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(rpc).toHaveBeenCalledWith("list_my_attempts", {
      p_limit: 5,
      p_before: "2026-12-06T10:00:00.123456Z",
    });
  });

  it("answers 401 for a signed-out visitor", async () => {
    settings();
    rpc.mockResolvedValue({
      data: null,
      error: { message: "permission denied for function", code: "42501" },
    });
    const res = await route.GET(get(""));
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "not_signed_in" });
  });

  it("answers 400 bad_input for a bad limit or cursor without calling the database", async () => {
    settings();
    for (const query of ["?limit=0", "?limit=abc", "?before=yesterday"]) {
      const res = await route.GET(get(query));
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: "bad_input" });
    }
    expect(rpc).not.toHaveBeenCalled();
  });

  it("answers 429 with Retry-After from the 61st call of one address", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "");
    const address = ip();
    for (let n = 0; n < 60; n++) {
      expect((await route.GET(get("", address))).status).toBe(503);
    }
    const res = await route.GET(get("", address));
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({ error: "rate_limited" });
    expect(Number(res.headers.get("Retry-After"))).toBeGreaterThanOrEqual(1);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    // another address is not affected
    expect((await route.GET(get(""))).status).toBe(503);
  });

  it("only exports GET, so other methods get 405 from Next", () => {
    for (const m of ["POST", "PUT", "PATCH", "DELETE"]) {
      expect(Object.keys(route)).not.toContain(m);
    }
  });
});
