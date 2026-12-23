// @vitest-environment node
// The two bookmark calls against a client that fails in the ways the database
// does (queue task t58). The database itself is tested in bookmarks-db.test.ts.
import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";

import { listBookmarks, readToggle, setBookmark } from "./bookmarks-api";

type Call = [string, Record<string, unknown> | undefined];

// A client whose rpc answers with the given result and remembers what it was asked.
function answering(
  result: { data?: unknown; error?: { message: string; code?: string } },
  calls: Call[] = [],
) {
  return {
    rpc: async (name: string, args?: Record<string, unknown>) => {
      calls.push([name, args]);
      return { data: result.data ?? null, error: result.error ?? null };
    },
  } as unknown as SupabaseClient;
}

const body = (result: { status: number; body: unknown }) =>
  result.body as Record<string, unknown>;

describe("readToggle", () => {
  it("reads a question id and a switch", () => {
    expect(readToggle({ questionId: "q-12", on: true })).toEqual({
      questionId: "q-12",
      on: true,
    });
    expect(
      readToggle({ questionId: "x".repeat(80), on: false }),
    ).not.toBeNull();
  });

  it("refuses everything else", () => {
    for (const bad of [
      null,
      undefined,
      "x",
      5,
      [],
      {},
      { questionId: "q-1" },
      { on: true },
      { questionId: "", on: true },
      { questionId: "x".repeat(81), on: true },
      { questionId: 5, on: true },
      { questionId: "q-1", on: "true" },
      { questionId: "q-1", on: 1 },
      { questionId: "q-1", on: null },
    ]) {
      expect(readToggle(bad)).toBeNull();
    }
  });
});

describe("setBookmark", () => {
  it("asks the database with the two arguments and nothing else", async () => {
    const calls: Call[] = [];
    const supabase = answering({ data: { bookmarked: true, count: 3 } }, calls);
    const result = await setBookmark(supabase, {
      questionId: "q-12",
      on: true,
      user_id: "someone-else",
    });
    expect(result.status).toBe(200);
    expect(result.body).toEqual({ bookmarked: true, count: 3 });
    expect(calls).toEqual([
      ["set_bookmark", { p_question_id: "q-12", p_on: true }],
    ]);
  });

  it("is 400 bad_input for a bad body and never calls the database", async () => {
    const calls: Call[] = [];
    const supabase = answering({ data: { bookmarked: true, count: 1 } }, calls);
    for (const bad of [
      null,
      {},
      { questionId: "q-1" },
      { questionId: "", on: true },
    ]) {
      const result = await setBookmark(supabase, bad);
      expect(result.status).toBe(400);
      expect(body(result)).toEqual({ error: "bad_input" });
    }
    expect(calls).toHaveLength(0);
  });

  it("keeps only bookmarked and count from the reply", async () => {
    const supabase = answering({
      data: { bookmarked: false, count: 0, leaked: "x" },
    });
    expect(
      (await setBookmark(supabase, { questionId: "q-1", on: false })).body,
    ).toEqual({ bookmarked: false, count: 0 });
  });

  it("is 502 when the reply is not what the function returns", async () => {
    for (const data of [
      null,
      "x",
      {},
      { bookmarked: "yes", count: 1 },
      { bookmarked: true, count: -1 },
      { bookmarked: true, count: 1.5 },
    ]) {
      const result = await setBookmark(answering({ data }), {
        questionId: "q-1",
        on: true,
      });
      expect(result.status).toBe(502);
      expect(body(result)).toEqual({ error: "server_error" });
    }
  });

  it("maps the database's words to statuses", async () => {
    const cases: [{ message: string; code?: string }, number, string][] = [
      [
        { message: "permission denied for function", code: "42501" },
        401,
        "not_signed_in",
      ],
      [
        { message: "permission denied for function set_bookmark" },
        401,
        "not_signed_in",
      ],
      [{ message: "not_signed_in" }, 401, "not_signed_in"],
      [{ message: "bad_input" }, 400, "bad_input"],
      [{ message: "limit_reached" }, 409, "limit_reached"],
      [{ message: "connection reset by peer" }, 502, "server_error"],
    ];
    for (const [error, status, code] of cases) {
      const result = await setBookmark(answering({ error }), {
        questionId: "q-1",
        on: true,
      });
      expect(result.status).toBe(status);
      expect(body(result)).toEqual({ error: code });
    }
  });

  it("does not pass an unknown database message on to the browser", async () => {
    const result = await setBookmark(
      answering({
        error: { message: 'relation "public.bookmarks" is broken' },
      }),
      { questionId: "q-1", on: true },
    );
    expect(JSON.stringify(result.body)).not.toContain("relation");
  });
});

describe("listBookmarks", () => {
  const page = {
    items: [
      { questionId: "q-3", createdAt: "2026-12-10T13:00:00.444444+00:00" },
      { questionId: "q-2", createdAt: "2026-12-10T12:00:00.333333+00:00" },
    ],
    next: "2026-12-10T12:00:00.333333Z",
  };

  it("passes the limit and cursor on, with 20 as the default", async () => {
    const calls: Call[] = [];
    const supabase = answering({ data: page }, calls);
    expect(
      (await listBookmarks(supabase, { limit: null, before: null })).status,
    ).toBe(200);
    await listBookmarks(supabase, {
      limit: "5",
      before: "2026-12-06T10:00:00.123456Z",
    });
    expect(calls).toEqual([
      ["list_my_bookmarks", { p_limit: 20, p_before: null }],
      [
        "list_my_bookmarks",
        { p_limit: 5, p_before: "2026-12-06T10:00:00.123456Z" },
      ],
    ]);
  });

  it("is 400 bad_input for a bad limit or cursor and never calls the database", async () => {
    const calls: Call[] = [];
    const supabase = answering({ data: page }, calls);
    for (const query of [
      { limit: "0", before: null },
      { limit: "101", before: null },
      { limit: "abc", before: null },
      { limit: "5.0", before: null },
      { limit: null, before: "yesterday" },
      { limit: null, before: "2026-13-45T00:00:00Z" },
    ]) {
      const result = await listBookmarks(supabase, query);
      expect(result.status).toBe(400);
      expect(body(result)).toEqual({ error: "bad_input" });
    }
    expect(calls).toHaveLength(0);
  });

  it("returns the page as the database gave it", async () => {
    const result = await listBookmarks(answering({ data: page }), {
      limit: null,
      before: null,
    });
    expect(result.body).toEqual(page);
  });

  it("keeps only the listed fields", async () => {
    const result = await listBookmarks(
      answering({
        data: {
          items: [
            {
              questionId: "q-1",
              createdAt: "2026-12-10T10:00:00Z",
              userId: "u",
            },
          ],
          next: null,
          debug: true,
        },
      }),
      { limit: null, before: null },
    );
    expect(result.body).toEqual({
      items: [{ questionId: "q-1", createdAt: "2026-12-10T10:00:00Z" }],
      next: null,
    });
  });

  it("is 502 for a reply that is not a page", async () => {
    for (const data of [
      null,
      {},
      { items: "x", next: null },
      { items: [{ questionId: "", createdAt: "t" }], next: null },
      { items: [], next: "not a cursor" },
      {
        items: Array.from({ length: 101 }, (_, n) => ({
          questionId: `q-${n}`,
          createdAt: "2026-12-10T10:00:00Z",
        })),
        next: null,
      },
    ]) {
      const result = await listBookmarks(answering({ data }), {
        limit: null,
        before: null,
      });
      expect(result.status).toBe(502);
    }
  });

  it("maps the database's words to statuses", async () => {
    const result = await listBookmarks(
      answering({ error: { message: "permission denied", code: "42501" } }),
      { limit: null, before: null },
    );
    expect(result.status).toBe(401);
    const broken = await listBookmarks(
      answering({ error: { message: "boom" } }),
      { limit: null, before: null },
    );
    expect(broken.status).toBe(502);
  });
});
