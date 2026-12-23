import { describe, expect, it } from "vitest";

import { guardWrite } from "./attempts-route";
import { createLimiter } from "./rate-limit";
import { isCrossSite, readCapped } from "./request-guard";

const URL_ = "https://cmat.test/api/bookmarks";
const post = (headers: Record<string, string>, body = "{}") =>
  new Request(URL_, { method: "POST", headers, body });

describe("isCrossSite", () => {
  it("trusts Sec-Fetch-Site first", () => {
    expect(isCrossSite(post({ "sec-fetch-site": "same-origin" }))).toBe(false);
    expect(isCrossSite(post({ "sec-fetch-site": "same-site" }))).toBe(true);
    expect(isCrossSite(post({ "sec-fetch-site": "cross-site" }))).toBe(true);
  });

  it("falls back to Origin against the host asked for", () => {
    expect(isCrossSite(post({ origin: "https://cmat.test" }))).toBe(false);
    expect(isCrossSite(post({ origin: "https://evil.test" }))).toBe(true);
    expect(isCrossSite(post({ origin: "null" }))).toBe(true);
    expect(
      isCrossSite(
        post({
          origin: "https://public.test",
          "x-forwarded-host": "public.test",
        }),
      ),
    ).toBe(false);
  });

  it("lets a caller that is not a web page through", () => {
    expect(isCrossSite(post({}))).toBe(false);
  });
});

function chunked(parts: string[], seen: { pulled: number }): Request {
  const stream = new ReadableStream<Uint8Array>(
    {
      pull(controller) {
        const part = parts[seen.pulled];
        if (part === undefined) return controller.close();
        seen.pulled += 1;
        controller.enqueue(new TextEncoder().encode(part));
      },
    },
    { highWaterMark: 0 },
  );
  return new Request(URL_, {
    method: "POST",
    body: stream,
    duplex: "half",
  } as RequestInit);
}

describe("readCapped", () => {
  it("joins the chunks of a small body", async () => {
    expect(await readCapped(chunked(["ab", "cd"], { pulled: 0 }), 4)).toBe(
      "abcd",
    );
  });

  it("stops reading at the cap", async () => {
    const seen = { pulled: 0 };
    const parts = Array.from({ length: 100 }, () => "x".repeat(10));
    expect(await readCapped(chunked(parts, seen), 25)).toBeNull();
    expect(seen.pulled).toBe(3);
  });
});

describe("guardWrite", () => {
  const guard = { limiter: createLimiter(1, 60_000), maxBytes: 100 };

  it("refuses another site without using up the address's limit", async () => {
    const bad = await guardWrite(
      post({ "sec-fetch-site": "cross-site" }),
      "a",
      guard,
    );
    expect("reply" in bad && bad.reply.status).toBe(403);
    const good = await guardWrite(post({}, '{"on":true}'), "a", guard);
    expect(good).toEqual({ body: { on: true } });
  });
});
