// @vitest-environment node
// The history list, first against a client that fails in the ways the database
// does. The real database side is tested in attempts-history-db.test.ts.
import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";

import {
  historyKey,
  listHistory,
  parseHistory,
  readBefore,
  readLimit,
} from "./attempts-history";

const ID = "30000000-0000-0000-0000-000000000001";
const item = {
  id: ID,
  test: "mock-1",
  title: "Mock 1",
  status: "submitted",
  startedAt: "2026-12-02T10:00:00.123456+00:00",
  submittedAt: "2026-12-02T11:00:00+00:00",
  score: 2.75,
  total: 4,
};

// A client that records the rpc call and answers with the given result.
function answering(result: {
  data?: unknown;
  error?: { message: string; code?: string };
}) {
  const calls: { name: string; args: unknown }[] = [];
  const client = {
    rpc: async (name: string, args: unknown) => {
      calls.push({ name, args });
      return { data: result.data ?? null, error: result.error ?? null };
    },
  } as unknown as SupabaseClient;
  return { client, calls };
}

const none = { limit: null, before: null };

describe("what is checked before the database is asked", () => {
  it("reads the limit as a whole number from 1 to 100, default 20", () => {
    expect(readLimit(null)).toBe(20);
    expect(readLimit("1")).toBe(1);
    expect(readLimit("100")).toBe(100);
    for (const bad of [
      "",
      "0",
      "-1",
      "101",
      "1000",
      "05",
      "5.0",
      "1e1",
      "0x10",
      " 5",
      "5 ",
      "5abc",
      "NaN",
      "Infinity",
    ]) {
      expect(readLimit(bad), bad).toBeNull();
    }
  });

  it("reads the cursor only in the form the database writes", () => {
    expect(readBefore(null)).toBeNull();
    expect(readBefore("2026-12-06T10:00:00.123456Z")).toBe(
      "2026-12-06T10:00:00.123456Z",
    );
    expect(readBefore("2026-12-06T10:00:00Z")).toBe("2026-12-06T10:00:00Z");
    for (const bad of [
      "",
      "yesterday",
      "2026-12-06",
      "2026-12-06T10:00:00+00:00",
      "2026-12-06 10:00:00Z",
      "2026-13-45T10:00:00Z",
      "2026-12-06T10:00:00.1234567Z",
      "2026-12-06T10:00:00Z'; drop table attempts; --",
    ]) {
      expect(readBefore(bad), bad).toBeUndefined();
    }
  });

  it("answers 400 bad_input and never calls the database for a bad query", async () => {
    const { client, calls } = answering({});
    for (const query of [
      { limit: "0", before: null },
      { limit: "abc", before: null },
      { limit: null, before: "tomorrow" },
    ]) {
      const result = await listHistory(client, query);
      expect(result).toEqual({ status: 400, body: { error: "bad_input" } });
    }
    expect(calls).toHaveLength(0);
  });
});

describe("the call itself", () => {
  it("sends the default limit and no cursor", async () => {
    const { client, calls } = answering({ data: { items: [], next: null } });
    const result = await listHistory(client, none);
    expect(calls).toEqual([
      { name: "list_my_attempts", args: { p_limit: 20, p_before: null } },
    ]);
    expect(result).toEqual({ status: 200, body: { items: [], next: null } });
  });

  it("passes limit and cursor through and returns the page", async () => {
    const page = { items: [item], next: "2026-12-02T10:00:00.123456Z" };
    const { client, calls } = answering({ data: page });
    const result = await listHistory(client, {
      limit: "1",
      before: "2026-12-06T10:00:00.123456Z",
    });
    expect(calls[0]!.args).toEqual({
      p_limit: 1,
      p_before: "2026-12-06T10:00:00.123456Z",
    });
    expect(result).toEqual({ status: 200, body: page });
  });
});

describe("what the database can say", () => {
  const cases: [string, { message: string; code?: string }, number, string][] =
    [
      ["not signed in", { message: "not_signed_in" }, 401, "not_signed_in"],
      [
        "a signed-out caller stopped by Postgres",
        {
          message: "permission denied for function list_my_attempts",
          code: "42501",
        },
        401,
        "not_signed_in",
      ],
      ["bad input", { message: "bad_input" }, 400, "bad_input"],
      ["anything else", { message: "connection reset" }, 502, "server_error"],
      ["nothing readable", { message: "" }, 502, "server_error"],
    ];
  it.each(cases)("maps %s", async (_name, error, status, code) => {
    const { client } = answering({ error });
    expect(await listHistory(client, none)).toEqual({
      status,
      body: { error: code },
    });
  });

  it("answers 502 when what comes back is not a page", async () => {
    for (const data of [
      null,
      "x",
      [],
      { items: "x", next: null },
      { items: [{ ...item, status: "weird" }], next: null },
      { items: [{ ...item, id: "nope" }], next: null },
      { items: [{ ...item, total: -1 }], next: null },
      { items: [{ ...item, total: 1.5 }], next: null },
      { items: [{ ...item, score: Number.POSITIVE_INFINITY }], next: null },
      { items: Array.from({ length: 101 }, () => item), next: null },
      { items: [], next: "tomorrow" },
    ]) {
      const { client } = answering({ data });
      const result = await listHistory(client, none);
      expect(result.status).toBe(502);
    }
  });
});

describe("what leaves the server", () => {
  it("keeps only the listed fields, even if the database sent more", () => {
    const sneaky = {
      ...item,
      correct: 2,
      explanation: { why: "secret" },
      questions: [{ stem: "x" }],
    };
    const page = parseHistory({ items: [sneaky], next: null });
    expect(page).toEqual({ items: [item], next: null });
    expect(JSON.stringify(page)).not.toContain("secret");
  });

  it("accepts an open attempt with no score and no total", () => {
    const open = {
      ...item,
      status: "in_progress",
      submittedAt: null,
      score: null,
      total: null,
    };
    expect(parseHistory({ items: [open], next: null })?.items[0]).toEqual(open);
  });
});

describe("the rate limit key", () => {
  it("is the first forwarded address, or unknown", () => {
    const req = (headers: Record<string, string>) =>
      new Request("http://localhost/api/attempts/history", { headers });
    expect(historyKey(req({ "x-forwarded-for": " 1.2.3.4 , 5.6.7.8" }))).toBe(
      "1.2.3.4",
    );
    expect(historyKey(req({}))).toBe("unknown");
  });
});
