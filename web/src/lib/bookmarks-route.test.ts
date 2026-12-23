// @vitest-environment node
// GET and POST /api/bookmarks: the route end to end with a stand-in for the
// Supabase server client, so the 503, 401, 400, 409, 413 and 429 answers and the
// headers are the ones a browser would see (queue task t58).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.fn();
vi.mock("@/lib/supabase/server", () => ({
  createServerAuthClient: async () => ({ rpc }),
}));

import * as route from "@/app/api/bookmarks/route";

// The limiters count per address and live as long as this file, so each test
// uses its own address.
let counter = 0;
const ip = () => `10.2.0.${++counter}`;

const get = (query = "", address = ip()) =>
  new Request(`http://localhost/api/bookmarks${query}`, {
    headers: { "x-forwarded-for": address },
  });

const post = (payload: unknown, address = ip(), raw?: string) =>
  new Request("http://localhost/api/bookmarks", {
    method: "POST",
    headers: { "x-forwarded-for": address, "content-type": "application/json" },
    body: raw ?? JSON.stringify(payload),
  });

const settings = () => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://abcdefgh.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_xyz");
};
const noSettings = () => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "");
};

beforeEach(() => {
  rpc.mockReset();
});
afterEach(() => {
  vi.unstubAllEnvs();
});

describe("GET /api/bookmarks", () => {
  it("answers 503 accounts_off without keys, uncached", async () => {
    noSettings();
    const res = await route.GET(get());
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "accounts_off" });
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(rpc).not.toHaveBeenCalled();
  });

  it("answers 200 with the page and passes the query on", async () => {
    settings();
    rpc.mockResolvedValue({ data: { items: [], next: null }, error: null });
    const res = await route.GET(
      get("?limit=5&before=2026-12-06T10:00:00.123456Z"),
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ items: [], next: null });
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(rpc).toHaveBeenCalledWith("list_my_bookmarks", {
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
    const res = await route.GET(get());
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
    noSettings();
    const address = ip();
    for (let n = 0; n < 60; n++) {
      expect((await route.GET(get("", address))).status).toBe(503);
    }
    const res = await route.GET(get("", address));
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({ error: "rate_limited" });
    expect(Number(res.headers.get("Retry-After"))).toBeGreaterThanOrEqual(1);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect((await route.GET(get())).status).toBe(503);
  });
});

describe("POST /api/bookmarks", () => {
  it("answers 503 accounts_off without keys, uncached", async () => {
    noSettings();
    const res = await route.POST(post({ questionId: "q-1", on: true }));
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "accounts_off" });
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(rpc).not.toHaveBeenCalled();
  });

  it("answers 200 and calls set_bookmark with the two arguments", async () => {
    settings();
    rpc.mockResolvedValue({
      data: { bookmarked: true, count: 2 },
      error: null,
    });
    const res = await route.POST(post({ questionId: "q-1", on: true }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ bookmarked: true, count: 2 });
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(rpc).toHaveBeenCalledWith("set_bookmark", {
      p_question_id: "q-1",
      p_on: true,
    });
  });

  it("answers 401 for a signed-out visitor", async () => {
    settings();
    rpc.mockResolvedValue({
      data: null,
      error: { message: "permission denied for function", code: "42501" },
    });
    const res = await route.POST(post({ questionId: "q-1", on: true }));
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "not_signed_in" });
  });

  it("answers 409 limit_reached when the list is full", async () => {
    settings();
    rpc.mockResolvedValue({ data: null, error: { message: "limit_reached" } });
    const res = await route.POST(post({ questionId: "q-1", on: true }));
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "limit_reached" });
  });

  it("answers 400 bad_input for a bad or missing body without calling the database", async () => {
    settings();
    for (const request of [
      post({ questionId: "", on: true }),
      post({ questionId: "q-1" }),
      post({ on: true }),
      post(null, ip(), "not json"),
      post(null, ip(), ""),
    ]) {
      const res = await route.POST(request);
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: "bad_input" });
    }
    expect(rpc).not.toHaveBeenCalled();
  });

  it("answers 413 for a body over 4 KB without calling the database", async () => {
    settings();
    const res = await route.POST(
      post({ questionId: "q-1", on: true, pad: "x".repeat(5000) }),
    );
    expect(res.status).toBe(413);
    expect(await res.json()).toEqual({ error: "too_large" });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("answers 429 from the 61st write of one address, others unaffected", async () => {
    noSettings();
    const address = ip();
    for (let n = 0; n < 60; n++) {
      const res = await route.POST(
        post({ questionId: "q-1", on: true }, address),
      );
      expect(res.status).toBe(503);
    }
    const res = await route.POST(
      post({ questionId: "q-1", on: true }, address),
    );
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({ error: "rate_limited" });
    expect(Number(res.headers.get("Retry-After"))).toBeGreaterThanOrEqual(1);
    expect(
      (await route.POST(post({ questionId: "q-1", on: true }))).status,
    ).toBe(503);
  });
});

describe("methods", () => {
  it("exports only GET and POST, so other methods get 405 from Next", () => {
    for (const m of ["PUT", "PATCH", "DELETE"]) {
      expect(Object.keys(route)).not.toContain(m);
    }
  });
});
