import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/config", () => ({
  authConfig: () => ({ url: "https://x.supabase.co", key: "k" }),
}));
vi.mock("@/lib/supabase/server", () => ({
  createServerAuthClient: async () => ({}),
}));

import { withStudent } from "@/lib/attempts-route";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("withStudent error logging", () => {
  it("logs one safe line and still answers 502 server_error", async () => {
    const lines: string[] = [];
    vi.spyOn(console, "error").mockImplementation((line: unknown) => {
      lines.push(String(line));
    });
    const request = new Request("http://localhost/api/attempts", {
      headers: { "x-request-id": "req-77" },
    });
    const res = await withStudent(async () => {
      throw Object.assign(new Error("answers=[1,2] token=sb-secret"), {
        code: "ECONNRESET",
      });
    }, request);
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ error: "server_error" });
    expect(lines).toHaveLength(1);
    expect(JSON.parse(lines[0])).toEqual({
      level: "error",
      route: "withStudent",
      code: "ECONNRESET",
      status: 502,
      requestId: "req-77",
    });
    expect(lines[0]).not.toContain("sb-secret");
    expect(lines[0]).not.toContain("answers");
  });

  it("works without a request and logs request id none", async () => {
    const lines: string[] = [];
    vi.spyOn(console, "error").mockImplementation((line: unknown) => {
      lines.push(String(line));
    });
    const res = await withStudent(async () => {
      throw new Error("x");
    });
    expect(res.status).toBe(502);
    expect(JSON.parse(lines[0]).requestId).toBe("none");
  });

  it("does not log a normal answer", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await withStudent(async () => ({
      status: 200,
      body: { ok: true },
    }));
    expect(res.status).toBe(200);
    expect(spy).not.toHaveBeenCalled();
  });
});
