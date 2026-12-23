// @vitest-environment node
// A failed code exchange in /auth/callback logs one safe line (t50): route,
// the error's short code, status and request id, and nothing from the link.
import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";

const exchange = vi.fn();
vi.mock("@/lib/supabase/config", async (original) => ({
  ...(await original<typeof import("@/lib/supabase/config")>()),
  authConfig: () => ({ url: "https://x.supabase.co", key: "k" }),
}));
vi.mock("@/lib/supabase/server", () => ({
  createServerAuthClient: async () => ({
    auth: { exchangeCodeForSession: exchange },
  }),
}));

import { GET } from "@/app/auth/callback/route";

function call(query: string, headers: Record<string, string> = {}) {
  return GET(
    new NextRequest(`http://localhost:3100/auth/callback${query}`, {
      headers,
    }),
  );
}

afterEach(() => {
  exchange.mockReset();
  vi.restoreAllMocks();
});

describe("auth callback logging", () => {
  it("logs one safe line when the exchange fails, and still goes to sign-in", async () => {
    const lines: string[] = [];
    vi.spyOn(console, "error").mockImplementation((line: unknown) => {
      lines.push(String(line));
    });
    exchange.mockResolvedValue({
      error: Object.assign(new Error("code SECRET-CODE-123 expired"), {
        code: "flow_state_expired",
      }),
    });
    const res = await call("?code=SECRET-CODE-123", { "x-request-id": "r-9" });
    expect(res.status).toBe(307);
    expect(new URL(res.headers.get("location")!).search).toBe(
      "?error=callback",
    );
    expect(lines).toHaveLength(1);
    expect(JSON.parse(lines[0])).toEqual({
      level: "error",
      route: "auth/callback",
      code: "flow_state_expired",
      status: 302,
      requestId: "r-9",
    });
    expect(lines[0]).not.toContain("SECRET");
  });

  it("logs nothing when the exchange works", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    exchange.mockResolvedValue({ error: null });
    const res = await call("?code=abc&next=/dashboard");
    expect(res.status).toBe(307);
    expect(spy).not.toHaveBeenCalled();
  });

  it("logs nothing when there is no code (nothing was exchanged)", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await call("");
    expect(res.status).toBe(307);
    expect(exchange).not.toHaveBeenCalled();
    expect(spy).not.toHaveBeenCalled();
  });
});
