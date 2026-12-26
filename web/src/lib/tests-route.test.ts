// @vitest-environment node
// GET /api/tests: the route end to end with a stand-in for the Supabase server
// client, so the 503, 401, 502 and 429 answers and the headers are the ones a
// browser would see; plus the parser that keeps only the listed fields.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.fn();
vi.mock("@/lib/supabase/server", () => ({
  createServerAuthClient: async () => ({ rpc }),
}));

import * as route from "@/app/api/tests/route";
import { parseTestList } from "@/lib/tests-api";

let counter = 0;
const ip = () => `10.2.0.${++counter}`;

function get(address = ip()): Request {
  return new Request("http://localhost/api/tests", {
    headers: { "x-forwarded-for": address },
  });
}

const settings = () => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://abcdefgh.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_xyz");
};

const item = {
  slug: "dev-roundtrip",
  title: "Dev test",
  durationMinutes: 60,
  marksPerCorrect: 1,
  marksLostPerWrong: 0,
  questionCount: 5,
  attempts: 2,
  inProgress: true,
};

beforeEach(() => {
  rpc.mockReset();
});
afterEach(() => {
  vi.unstubAllEnvs();
});

describe("GET /api/tests", () => {
  it("answers 503 accounts_off without keys, uncached", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "");
    const res = await route.GET(get());
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "accounts_off" });
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(rpc).not.toHaveBeenCalled();
  });

  it("answers 200 with the list, uncached, calling the function", async () => {
    settings();
    rpc.mockResolvedValue({ data: { items: [item] }, error: null });
    const res = await route.GET(get());
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ items: [item] });
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(rpc).toHaveBeenCalledWith("list_published_tests");
  });

  it("drops fields the list does not name", async () => {
    settings();
    rpc.mockResolvedValue({
      data: { items: [{ ...item, answerKey: "B", stem: "secret" }] },
      error: null,
    });
    const res = await route.GET(get());
    expect(res.status).toBe(200);
    expect(JSON.stringify(await res.json())).not.toMatch(/answerKey|secret/);
  });

  it("answers 401 for a signed-out visitor (permission denied)", async () => {
    settings();
    rpc.mockResolvedValue({
      data: null,
      error: { message: "permission denied for function", code: "42501" },
    });
    const res = await route.GET(get());
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "not_signed_in" });
  });

  it("answers 401 when the function itself says not_signed_in", async () => {
    settings();
    rpc.mockResolvedValue({
      data: null,
      error: { message: "not_signed_in" },
    });
    const res = await route.GET(get());
    expect(res.status).toBe(401);
  });

  it.each([
    ["PGRST202", "function public.list_published_tests was not found"],
    ["PGRST204", "column public.tests.valid_until was not found"],
    ["42703", "column valid_until does not exist"],
  ])(
    "answers 503 not_set_up for missing schema code %s without exposing details",
    async (code, message) => {
      settings();
      rpc.mockResolvedValue({ data: null, error: { code, message } });
      const res = await route.GET(get());
      expect(res.status).toBe(503);
      expect(await res.json()).toEqual({ error: "not_set_up" });
      expect(res.headers.get("Cache-Control")).toBe("no-store");
    },
  );

  it("answers 502 for another database error, without its text", async () => {
    settings();
    rpc.mockResolvedValue({
      data: null,
      error: { message: "relation public.tests does not exist" },
    });
    const res = await route.GET(get());
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ error: "server_error" });
  });

  it("answers 502 when the answer has the wrong shape", async () => {
    settings();
    rpc.mockResolvedValue({ data: { items: [{ slug: 1 }] }, error: null });
    const res = await route.GET(get());
    expect(res.status).toBe(502);
  });

  it("logs a thrown error once with the request id, and answers 502", async () => {
    settings();
    const lines: string[] = [];
    vi.spyOn(console, "error").mockImplementation((line: unknown) => {
      lines.push(String(line));
    });
    rpc.mockRejectedValue(Object.assign(new Error("boom"), { code: "ECONN" }));
    const res = await route.GET(
      new Request("http://localhost/api/tests", {
        headers: { "x-forwarded-for": ip(), "x-request-id": "req-tests-1" },
      }),
    );
    expect(res.status).toBe(502);
    expect(lines).toHaveLength(1);
    expect(JSON.parse(lines[0]).requestId).toBe("req-tests-1");
    vi.restoreAllMocks();
  });

  it("answers 429 with Retry-After past 600 a minute per address", async () => {
    settings();
    rpc.mockResolvedValue({ data: { items: [] }, error: null });
    const address = ip();
    for (let i = 0; i < 600; i++) {
      expect((await route.GET(get(address))).status).toBe(200);
    }
    const res = await route.GET(get(address));
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({ error: "rate_limited" });
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(Number(res.headers.get("Retry-After"))).toBeGreaterThan(0);
  });
});

describe("parseTestList", () => {
  it("accepts an empty list and refuses a non-list", () => {
    expect(parseTestList({ items: [] })).toEqual({ items: [] });
    expect(parseTestList(null)).toBeNull();
    expect(parseTestList({ items: "x" })).toBeNull();
  });

  it("refuses more than 200 tests", () => {
    expect(
      parseTestList({ items: Array.from({ length: 201 }, () => item) }),
    ).toBeNull();
  });
});
