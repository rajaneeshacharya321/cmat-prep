// @vitest-environment node
// GET /api/account/export and POST /api/account/delete end to end with a
// stand-in for the Supabase server client, so the statuses and headers are the
// ones a browser would see (docs/T-049.md).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.fn();
vi.mock("@/lib/supabase/server", () => ({
  createServerAuthClient: async () => ({ rpc }),
}));

import * as deleteRoute from "@/app/api/account/delete/route";
import * as exportRoute from "@/app/api/account/export/route";

let counter = 0;
const ip = () => `10.49.0.${++counter}`;

const get = (address = ip()) =>
  new Request("http://localhost/api/account/export", {
    headers: { "x-forwarded-for": address },
  });

const post = (body: string, address = ip()) =>
  new Request("http://localhost/api/account/delete", {
    method: "POST",
    headers: { "x-forwarded-for": address },
    body,
  });

const confirmed = JSON.stringify({ confirm: "delete my data" });
const document = {
  exportedAt: "2026-12-21T00:00:00Z",
  profile: null,
  sheets: [],
  attempts: [],
};
const receipt = {
  deleted: { attempts: 1, answers: 2, sheets: 3, profile: 1 },
};
const denied = { code: "42501", message: "permission denied for function" };

beforeEach(() => {
  rpc.mockReset();
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://abcdefgh.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_xyz");
});
afterEach(() => {
  vi.unstubAllEnvs();
});

function accountsOff() {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "");
}

describe("GET /api/account/export", () => {
  it("answers 503 without keys", async () => {
    accountsOff();
    const res = await exportRoute.GET(get());
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "accounts_off" });
  });

  it("sends the document as an uncached attachment", async () => {
    rpc.mockResolvedValue({ data: document, error: null });
    const res = await exportRoute.GET(get());
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(document);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(res.headers.get("Content-Disposition")).toBe(
      'attachment; filename="cmat-my-data.json"',
    );
    expect(rpc.mock.calls).toEqual([["export_my_data"]]);
  });

  it("answers 401 signed out, with no attachment header", async () => {
    rpc.mockResolvedValue({ data: null, error: denied });
    const res = await exportRoute.GET(get());
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "not_signed_in" });
    expect(res.headers.get("Content-Disposition")).toBeNull();
  });

  it("answers 502 for a reply of the wrong shape", async () => {
    rpc.mockResolvedValue({ data: { nothing: true }, error: null });
    const res = await exportRoute.GET(get());
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ error: "server_error" });
  });

  it("answers 429 past five a minute", async () => {
    rpc.mockResolvedValue({ data: document, error: null });
    const address = ip();
    for (let i = 0; i < 5; i++) await exportRoute.GET(get(address));
    const res = await exportRoute.GET(get(address));
    expect(res.status).toBe(429);
    expect(res.headers.get("Retry-After")).not.toBeNull();
    expect(rpc).toHaveBeenCalledTimes(5);
  });
});

describe("POST /api/account/delete", () => {
  it("answers 503 without keys", async () => {
    accountsOff();
    const res = await deleteRoute.POST(post(confirmed));
    expect(res.status).toBe(503);
    expect(rpc).not.toHaveBeenCalled();
  });

  it.each([
    "",
    "not json",
    "null",
    "[]",
    "{}",
    '{"confirm":true}',
    '{"confirm":"Delete my data"}',
  ])("refuses %j before the database", async (body) => {
    const res = await deleteRoute.POST(post(body));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "bad_input" });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("deletes with no user id and returns the receipt", async () => {
    rpc.mockResolvedValue({ data: receipt, error: null });
    const res = await deleteRoute.POST(post(confirmed));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(receipt);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(rpc.mock.calls).toEqual([["delete_my_data"]]);
  });

  it("answers 401 signed out", async () => {
    rpc.mockResolvedValue({ data: null, error: denied });
    const res = await deleteRoute.POST(post(confirmed));
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "not_signed_in" });
  });

  it("answers 413 over 1 KB", async () => {
    const res = await deleteRoute.POST(post("x".repeat(1025)));
    expect(res.status).toBe(413);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("answers 429 past three a minute", async () => {
    const address = ip();
    for (let i = 0; i < 3; i++) await deleteRoute.POST(post("{}", address));
    const res = await deleteRoute.POST(post(confirmed, address));
    expect(res.status).toBe(429);
    expect(rpc).not.toHaveBeenCalled();
  });
});
