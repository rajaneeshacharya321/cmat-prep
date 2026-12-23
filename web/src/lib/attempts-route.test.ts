import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { POST as startRoute } from "@/app/api/attempts/route";
import { POST as submitRoute } from "@/app/api/attempts/[id]/submit/route";
import {
  guardStart,
  guardSubmit,
  START_MAX_BYTES,
  SUBMIT_MAX_BYTES,
} from "@/lib/attempts-route";

// Each test uses its own address, because the limiters count per address and
// live as long as the test file does.
let counter = 0;
function ip(): string {
  counter += 1;
  return `10.0.0.${counter}`;
}

function post(
  url: string,
  address: string,
  body?: string,
  extra: Record<string, string> = {},
): Request {
  return new Request(`http://localhost${url}`, {
    method: "POST",
    body,
    headers: { "x-forwarded-for": address, ...extra },
  });
}

const params = (id: string) => ({ params: Promise.resolve({ id }) });

beforeEach(() => {
  // No keys: the site is a guest desk and the routes answer 503.
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "");
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("POST /api/attempts guards", () => {
  it("answers 503 accounts_off without keys", async () => {
    const res = await startRoute(
      post("/api/attempts", ip(), JSON.stringify({ test: "sample" })),
    );
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "accounts_off" });
  });

  it("refuses a declared oversized body with 413 before the keys check", async () => {
    const res = await startRoute(
      post("/api/attempts", ip(), "{}", {
        "content-length": String(START_MAX_BYTES + 1),
      }),
    );
    expect(res.status).toBe(413);
    expect(await res.json()).toEqual({ error: "too_large" });
    expect(res.headers.get("Cache-Control")).toBe("no-store");
  });

  it("refuses an oversized body that declares no length", async () => {
    const res = await startRoute(
      post("/api/attempts", ip(), "x".repeat(START_MAX_BYTES + 1)),
    );
    expect(res.status).toBe(413);
  });

  it("counts bytes, not characters", async () => {
    // 2 bytes per character: under the cap in characters, over it in bytes.
    const body = "é".repeat(START_MAX_BYTES / 2 + 1);
    const res = await startRoute(post("/api/attempts", ip(), body));
    expect(res.status).toBe(413);
  });

  it("answers 429 with Retry-After after 30 starts a minute", async () => {
    const address = ip();
    for (let i = 0; i < 30; i += 1) {
      const res = await startRoute(post("/api/attempts", address, "{}"));
      expect(res.status).toBe(503);
    }
    const res = await startRoute(post("/api/attempts", address, "{}"));
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({ error: "rate_limited" });
    const retry = Number(res.headers.get("Retry-After"));
    expect(retry).toBeGreaterThanOrEqual(1);
    expect(retry).toBeLessThanOrEqual(60);
  });

  it("limits one address without touching another", async () => {
    const busy = ip();
    for (let i = 0; i < 31; i += 1) {
      await startRoute(post("/api/attempts", busy, "{}"));
    }
    const other = await startRoute(post("/api/attempts", ip(), "{}"));
    expect(other.status).toBe(503);
  });
});

describe("POST /api/attempts/[id]/submit guards", () => {
  it("answers 503 accounts_off without keys", async () => {
    const res = await submitRoute(
      post("/api/attempts/a1/submit", ip()),
      params("a1"),
    );
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "accounts_off" });
  });

  it("refuses an oversized body with 413", async () => {
    const res = await submitRoute(
      post("/api/attempts/a1/submit", ip(), "x".repeat(SUBMIT_MAX_BYTES + 1)),
      params("a1"),
    );
    expect(res.status).toBe(413);
    expect(await res.json()).toEqual({ error: "too_large" });
  });

  it("answers 429 with Retry-After after 10 submits a minute per attempt", async () => {
    const address = ip();
    for (let i = 0; i < 10; i += 1) {
      const res = await submitRoute(
        post("/api/attempts/a2/submit", address),
        params("a2"),
      );
      expect(res.status).toBe(503);
    }
    const res = await submitRoute(
      post("/api/attempts/a2/submit", address),
      params("a2"),
    );
    expect(res.status).toBe(429);
    expect(Number(res.headers.get("Retry-After"))).toBeGreaterThanOrEqual(1);
    // Another attempt from the same address has its own count.
    const next = await submitRoute(
      post("/api/attempts/a3/submit", address),
      params("a3"),
    );
    expect(next.status).toBe(503);
  });
});

describe("guards hand back the parsed body", () => {
  it("parses JSON for guardStart", async () => {
    const guarded = await guardStart(
      post("/api/attempts", ip(), JSON.stringify({ test: "sample" })),
    );
    expect(guarded).toEqual({ body: { test: "sample" } });
  });

  it("gives null for a body that is not JSON", async () => {
    const guarded = await guardSubmit(
      post("/api/attempts/a4/submit", ip(), "not json"),
      "a4",
    );
    expect(guarded).toEqual({ body: null });
  });
});
