import { describe, expect, it } from "vitest";

import type { FetchLike } from "./attempt-client";
import { loadBookmarks, toggleBookmark } from "./bookmark-client";

const answer =
  (status: number, body: unknown, seen: unknown[] = []): FetchLike =>
  async (input, init) => {
    seen.push({ input, init });
    return { status, json: async () => body };
  };

describe("toggleBookmark", () => {
  it("posts the question and the new state", async () => {
    const seen: unknown[] = [];
    const out = await toggleBookmark(
      "q-1",
      true,
      answer(200, { bookmarked: true, count: 1 }, seen),
    );
    expect(out).toEqual({ ok: true, value: { bookmarked: true, count: 1 } });
    expect(seen).toMatchObject([
      {
        input: "/api/bookmarks",
        init: { method: "POST", body: '{"questionId":"q-1","on":true}' },
      },
    ]);
  });

  it("passes a full list on as limit_reached", async () => {
    const out = await toggleBookmark(
      "q-1",
      true,
      answer(409, { error: "limit_reached" }),
    );
    expect(out).toEqual({ ok: false, error: "limit_reached" });
  });
});

describe("loadBookmarks", () => {
  it("asks for the first page, then the next with the cursor encoded", async () => {
    const seen: { input: string }[] = [];
    const fake = answer(200, { items: [], next: null }, seen);
    await loadBookmarks(null, fake);
    await loadBookmarks("2026-12-21T00:00:00+05:45", fake);
    expect(seen.map((s) => s.input)).toEqual([
      "/api/bookmarks",
      "/api/bookmarks?before=2026-12-21T00%3A00%3A00%2B05%3A45",
    ]);
  });

  it("says network when the call fails", async () => {
    const out = await loadBookmarks(null, async () => {
      throw new Error("offline");
    });
    expect(out).toEqual({ ok: false, error: "network" });
  });
});
