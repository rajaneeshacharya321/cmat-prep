import { describe, expect, it } from "vitest";
import { noticeFeed, type Notice } from "./notices";

// 22 December 2026, morning local time. All notices here are made up.
const now = new Date(2026, 11, 22, 9, 0).getTime();

const notice = (id: string, change: Partial<Notice> = {}): Notice => ({
  id,
  title: `Test notice ${id}`,
  publishedOn: "2026-12-10",
  checkedOn: "2026-12-20",
  sourceUrl: "https://example.org/notice",
  ...change,
});

describe("noticeFeed", () => {
  it("puts open notices first and the newest on top", () => {
    const feed = noticeFeed(
      [
        notice("older", { publishedOn: "2026-12-01" }),
        notice("done", { publishedOn: "2026-12-21", eventOn: "2026-12-21" }),
        notice("newer"),
      ],
      now,
    );
    expect(feed.entries.map((entry) => entry.id)).toEqual([
      "newer",
      "older",
      "done",
    ]);
    expect(feed.entries.map((entry) => entry.past)).toEqual([
      false,
      false,
      true,
    ]);
    expect(feed.held).toEqual([]);
  });

  it("keeps a stale notice but marks it for a recheck", () => {
    const feed = noticeFeed([notice("a", { checkedOn: "2026-10-01" })], now);
    expect(feed.entries[0].needsRecheck).toBe(true);
  });

  it("holds back what cannot be trusted", () => {
    const feed = noticeFeed(
      [
        notice("title", { title: "  " }),
        notice("http", { sourceUrl: "http://example.org" }),
        notice("url", { sourceUrl: "https://" }),
        notice("date", { publishedOn: "2026-02-30" }),
        notice("event", { eventOn: "" }),
        notice("ahead", { publishedOn: "2026-12-23" }),
        notice("checked", { checkedOn: "2026-12-23" }),
        notice("twice"),
        notice("twice"),
      ],
      now,
    );
    expect(feed.entries.map((entry) => entry.id)).toEqual(["twice"]);
    expect(feed.held).toEqual([
      { id: "title", reason: "no-title" },
      { id: "http", reason: "bad-source" },
      { id: "url", reason: "bad-source" },
      { id: "date", reason: "bad-date" },
      { id: "event", reason: "bad-date" },
      { id: "ahead", reason: "future-date" },
      { id: "checked", reason: "future-date" },
      { id: "twice", reason: "duplicate-id" },
    ]);
  });
});
