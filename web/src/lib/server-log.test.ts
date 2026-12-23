import { afterEach, describe, expect, it, vi } from "vitest";

import {
  buildServerLogLine,
  logServerError,
  requestIdFrom,
} from "@/lib/server-log";

afterEach(() => {
  vi.restoreAllMocks();
});

function capture(): string[] {
  const lines: string[] = [];
  vi.spyOn(console, "error").mockImplementation((line: unknown) => {
    lines.push(String(line));
  });
  return lines;
}

describe("logServerError", () => {
  it("prints exactly one JSON line with the four fields", () => {
    const lines = capture();
    const err = Object.assign(new Error("boom"), { code: "ECONNRESET" });
    logServerError("/api/attempts", err, { status: 502, requestId: "req-1" });
    expect(lines).toHaveLength(1);
    expect(JSON.parse(lines[0])).toEqual({
      level: "error",
      route: "/api/attempts",
      code: "ECONNRESET",
      status: 502,
      requestId: "req-1",
    });
  });

  it("never logs the message, stack, body, answers, cookies, tokens or keys", () => {
    const lines = capture();
    const err = Object.assign(
      new Error(
        "fail for answers=[2,1,3] cookie=sb-access-token=abc.def.ghi key=sb_secret_123",
      ),
      {
        code: "23505",
        body: { answers: [1, 2, 3] },
        headers: { cookie: "sb-token=secret", authorization: "Bearer xyz" },
        details: "Key (user_id)=(u-1) already exists",
      },
    );
    logServerError("/api/attempts/[id]/answers", err, {
      status: 500,
      requestId: "req-2",
    });
    const text = lines.join("\n");
    for (const secret of [
      "answers=",
      "sb-access-token",
      "abc.def.ghi",
      "sb_secret_123",
      "sb-token",
      "Bearer",
      "u-1",
      "stack",
      "at ",
      "[1,2,3]",
    ]) {
      expect(text).not.toContain(secret);
    }
    expect(JSON.parse(text).code).toBe("23505");
  });

  it("falls back to the error class name, then to unknown", () => {
    expect(buildServerLogLine("/api/x", new TypeError("x")).code).toBe(
      "TypeError",
    );
    expect(buildServerLogLine("/api/x", "a string secret").code).toBe(
      "unknown",
    );
    expect(buildServerLogLine("/api/x", null).code).toBe("unknown");
  });

  it("refuses an unsafe code, route or request id instead of logging it", () => {
    const err = Object.assign(new Error("m"), {
      code: "token abc 123",
      name: "Bad Name With Spaces",
    });
    const line = buildServerLogLine("/api/x?token=abc", err, {
      requestId: "id with spaces\nand a newline",
    });
    expect(line.code).toBe("unknown");
    expect(line.route).toBe("unknown");
    expect(line.requestId).toBe("none");
  });

  it("defaults the status to 500 and rejects out-of-range ones", () => {
    expect(buildServerLogLine("/api/x", null).status).toBe(500);
    expect(buildServerLogLine("/api/x", null, { status: 99 }).status).toBe(500);
    expect(buildServerLogLine("/api/x", null, { status: 1.5 }).status).toBe(
      500,
    );
    expect(buildServerLogLine("/api/x", null, { status: 502 }).status).toBe(
      502,
    );
  });

  it("never throws, even when console.error does", () => {
    vi.spyOn(console, "error").mockImplementation(() => {
      throw new Error("sink down");
    });
    expect(() => logServerError("/api/x", new Error("m"))).not.toThrow();
  });
});

describe("requestIdFrom", () => {
  it("uses a safe x-request-id", () => {
    const req = new Request("http://localhost/api/x", {
      headers: { "x-request-id": "abc-123" },
    });
    expect(requestIdFrom(req)).toBe("abc-123");
  });

  it("falls back to x-vercel-id", () => {
    const req = new Request("http://localhost/api/x", {
      headers: { "x-vercel-id": "fra1::abc-123" },
    });
    expect(requestIdFrom(req)).toBe("fra1::abc-123");
  });

  it("ignores an unsafe header and makes a fresh id", () => {
    const req = new Request("http://localhost/api/x", {
      headers: { "x-request-id": "<script>alert(1)</script>" },
    });
    const id = requestIdFrom(req);
    expect(id).not.toContain("<");
    expect(id).toMatch(/^[0-9a-f-]{36}$/);
  });
});
