// @vitest-environment node
// GET /api/activity: the route end to end with a stand-in for the Supabase
// server client, so the 503, 401, 400, 502 and 429 answers and the headers are
// the ones a browser would see; plus the readers of ?days= and ?offset=.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.fn();
vi.mock("@/lib/supabase/server", () => ({
  createServerAuthClient: async () => ({ rpc }),
}));

import * as route from "@/app/api/activity/route";
import { parseActivity, readDays, readOffset } from "@/lib/activity-api";

let counter = 0;
const ip = () => `10.3.0.${++counter}`;

function get(query: string, address = ip()): Request {
  return new Request(`http://localhost/api/activity${query}`, {
    headers: { "x-forwarded-for": address },
  });
}

const settings = () => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://abcdefgh.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_xyz");
};

const activity = {
  today: "2026-12-21",
  days: [{ day: "2026-12-20", minutes: 75, questions: 8, attempts: 2 }],
  currentStreak: 1,
  longestStreak: 4,
};

beforeEach(() => {
  rpc.mockReset();
});
afterEach(() => {
  vi.unstubAllEnvs();
});

describe("GET /api/activity", () => {
  it("answers 503 accounts_off without keys, uncached", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "");
    const res = await route.GET(get(""));
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "accounts_off" });
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(rpc).not.toHaveBeenCalled();
  });

  it("answers 200 and calls the function with the defaults", async () => {
    settings();
    rpc.mockResolvedValue({ data: activity, error: null });
    const res = await route.GET(get(""));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(activity);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(rpc).toHaveBeenCalledWith("my_activity", {
      p_days: 30,
      p_utc_offset_minutes: 345,
    });
  });

  it("passes days and a negative offset on", async () => {
    settings();
    rpc.mockResolvedValue({ data: activity, error: null });
    await route.GET(get("?days=7&offset=-300"));
    expect(rpc).toHaveBeenCalledWith("my_activity", {
      p_days: 7,
      p_utc_offset_minutes: -300,
    });
  });

  it.each([
    "?days=0",
    "?days=367",
    "?days=5abc",
    "?days=1e1",
    "?days=%205",
    "?days=",
    "?offset=841",
    "?offset=-841",
    "?offset=+60",
    "?offset=05",
    "?offset=abc",
  ])("answers 400 bad_input for %s without calling the database", async (q) => {
    settings();
    const res = await route.GET(get(q));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "bad_input" });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("drops fields the answer does not name", async () => {
    settings();
    rpc.mockResolvedValue({
      data: { ...activity, answerKey: "B", email: "a@b.c" },
      error: null,
    });
    const res = await route.GET(get(""));
    expect(res.status).toBe(200);
    expect(JSON.stringify(await res.json())).not.toMatch(/answerKey|a@b/);
  });

  it("answers 401 for a signed-out visitor (permission denied)", async () => {
    settings();
    rpc.mockResolvedValue({
      data: null,
      error: { message: "permission denied for function", code: "42501" },
    });
    const res = await route.GET(get(""));
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "not_signed_in" });
  });

  it("maps the function's own words", async () => {
    settings();
    rpc.mockResolvedValueOnce({
      data: null,
      error: { message: "not_signed_in" },
    });
    expect((await route.GET(get(""))).status).toBe(401);
    rpc.mockResolvedValueOnce({ data: null, error: { message: "bad_input" } });
    expect((await route.GET(get(""))).status).toBe(400);
  });

  it("answers 502 for another database error, without its text", async () => {
    settings();
    rpc.mockResolvedValue({
      data: null,
      error: { message: "relation public.attempts does not exist" },
    });
    const res = await route.GET(get(""));
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ error: "server_error" });
  });

  it("answers 502 when the answer has the wrong shape", async () => {
    settings();
    rpc.mockResolvedValue({ data: { today: "now" }, error: null });
    expect((await route.GET(get(""))).status).toBe(502);
  });

  it("answers 429 with Retry-After past 60 a minute per address", async () => {
    settings();
    rpc.mockResolvedValue({ data: activity, error: null });
    const address = ip();
    for (let i = 0; i < 60; i++) {
      expect((await route.GET(get("", address))).status).toBe(200);
    }
    const res = await route.GET(get("", address));
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({ error: "rate_limited" });
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(Number(res.headers.get("Retry-After"))).toBeGreaterThan(0);
  });
});

describe("readers", () => {
  it("readDays: default, edges, refusals", () => {
    expect(readDays(null)).toBe(30);
    expect(readDays("1")).toBe(1);
    expect(readDays("366")).toBe(366);
    expect(readDays("367")).toBeNull();
    expect(readDays("0")).toBeNull();
    expect(readDays("")).toBeNull();
  });

  it("readOffset: default, edges, refusals", () => {
    expect(readOffset(null)).toBe(345);
    expect(readOffset("0")).toBe(0);
    expect(readOffset("-840")).toBe(-840);
    expect(readOffset("840")).toBe(840);
    expect(readOffset("841")).toBeNull();
    expect(readOffset("-0")).toBeNull();
    expect(readOffset("00")).toBeNull();
  });

  it("parseActivity refuses a non-object and a bad day text", () => {
    expect(parseActivity(null)).toBeNull();
    expect(parseActivity({ ...activity, today: "21/12/2026" })).toBeNull();
    expect(parseActivity(activity)).toEqual(activity);
  });

  it("preserves numeric bounds and strips nested fields", () => {
    expect(
      parseActivity({
        ...activity,
        days: [{ ...activity.days[0], minutes: -1 }],
      }),
    ).toBeNull();
    expect(parseActivity({ ...activity, currentStreak: 1.5 })).toBeNull();
    expect(
      parseActivity({
        ...activity,
        days: Array.from({ length: 367 }, () => activity.days[0]),
      }),
    ).toBeNull();
    expect(
      parseActivity({
        ...activity,
        days: [{ ...activity.days[0], answerKey: "B" }],
      }),
    ).toEqual(activity);
  });
});
