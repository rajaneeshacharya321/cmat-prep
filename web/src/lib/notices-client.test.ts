import { describe, expect, it } from "vitest";

import {
  deleteNotice,
  fetchEditorNotices,
  fetchNotices,
  parseNotice,
  saveNotice,
} from "./notices-client";

const notice = {
  id: "n-1",
  title: "Exam application opens",
  sourceUrl: "https://example.org/notice",
  publishedOn: "2026-12-01",
  checkedOn: "2026-12-02",
  eventOn: "2027-01-15",
  published: true,
};

const reply =
  (status: number, body: unknown, seen: unknown[] = []): typeof fetch =>
  async (input, init) => {
    seen.push({ input: String(input), init });
    return new Response(JSON.stringify(body), {
      status,
      headers: { "Content-Type": "application/json" },
    });
  };

describe("parseNotice", () => {
  it("keeps a complete notice and optional event date", () => {
    expect(parseNotice(notice)).toEqual(notice);
  });

  it("defaults optional values without guessing required fields", () => {
    expect(
      parseNotice({
        id: "n-2",
        title: "A notice",
        sourceUrl: "https://example.org",
        publishedOn: "2026-12-01",
        checkedOn: "2026-12-02",
      }),
    ).toEqual({
      id: "n-2",
      title: "A notice",
      sourceUrl: "https://example.org",
      publishedOn: "2026-12-01",
      checkedOn: "2026-12-02",
      eventOn: undefined,
      published: false,
    });
    expect(parseNotice({ ...notice, checkedOn: null })).toBeNull();
  });
});

describe("notice requests", () => {
  it("fetches the public feed without caching", async () => {
    const seen: unknown[] = [];
    const result = await fetchNotices(reply(200, [notice], seen));
    expect(result).toEqual({ ok: true, value: [notice] });
    expect(seen).toMatchObject([
      { input: "/api/notices", init: { cache: "no-store" } },
    ]);
  });

  it("fetches the editor list from its protected route", async () => {
    const seen: unknown[] = [];
    const result = await fetchEditorNotices(reply(200, [notice], seen));
    expect(result.ok).toBe(true);
    expect(seen).toMatchObject([
      { input: "/api/editor/notices", init: { cache: "no-store" } },
    ]);
  });

  it("refuses a malformed list rather than returning partial rows", async () => {
    const result = await fetchNotices(reply(200, [notice, { id: "bad" }]));
    expect(result).toEqual({ ok: false, error: "server_error" });
  });

  it("saves a notice as JSON", async () => {
    const seen: unknown[] = [];
    const result = await saveNotice(
      { ...notice, id: undefined },
      reply(201, { id: "new" }, seen),
    );
    expect(result).toEqual({ ok: true, value: { id: "new" } });
    expect(seen).toMatchObject([
      {
        input: "/api/editor/notices",
        init: {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...notice, id: undefined }),
        },
      },
    ]);
  });

  it("deletes by notice ID", async () => {
    const seen: unknown[] = [];
    await deleteNotice("n-1", reply(200, { deleted: true }, seen));
    expect(seen).toMatchObject([
      {
        input: "/api/editor/notices",
        init: { method: "POST", body: JSON.stringify({ delete: "n-1" }) },
      },
    ]);
  });

  it("passes API errors through and reports network failures", async () => {
    expect(
      await fetchEditorNotices(reply(403, { error: "not_editor" })),
    ).toEqual({ ok: false, error: "not_editor" });
    expect(
      await fetchNotices(async () => {
        throw new Error("offline");
      }),
    ).toEqual({ ok: false, error: "network" });
  });
});
