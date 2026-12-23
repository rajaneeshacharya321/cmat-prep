// @vitest-environment node
// The report call against a client that fails in the ways the database does
// (queue task t53). The database itself is tested in question-reports-db.test.ts.
import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";

import {
  MAX_NOTE,
  MAX_QUESTION_ID,
  REPORT_KINDS,
  REPORT_MAX_BYTES,
  readReport,
  reportQuestion,
  reportWriteGuard,
} from "./reports-api";

type Call = [string, Record<string, unknown> | undefined];

const ATTEMPT = "7c9e6679-7425-40de-944b-e07fc1f90ae7";
const SAVED = { id: "0b8f9a52-3c1d-4e6f-8a21-5d4c7e9b1a30", created: true };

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

describe("readReport", () => {
  it("reads the four fields", () => {
    expect(
      readReport({
        questionId: "q-12",
        kind: "wrong_answer",
        note: "Option B is also correct.",
        attemptId: ATTEMPT,
      }),
    ).toEqual({
      questionId: "q-12",
      kind: "wrong_answer",
      note: "Option B is also correct.",
      attemptId: ATTEMPT,
    });
  });

  it("needs only a question id and a kind", () => {
    for (const kind of REPORT_KINDS) {
      expect(readReport({ questionId: "q-1", kind })).toEqual({
        questionId: "q-1",
        kind,
        note: null,
        attemptId: null,
      });
    }
    expect(
      readReport({
        questionId: "q-1",
        kind: "typo",
        note: null,
        attemptId: null,
      }),
    ).toEqual({ questionId: "q-1", kind: "typo", note: null, attemptId: null });
  });

  it("trims the way the database does and drops an empty note", () => {
    expect(
      readReport({ questionId: "  q-1  ", kind: "typo", note: "  hi  " }),
    ).toMatchObject({ questionId: "q-1", note: "hi" });
    expect(
      readReport({ questionId: "q-1", kind: "typo", note: "   \n " }),
    ).toMatchObject({ note: null });
  });

  it("drops fields it does not list", () => {
    const read = readReport({
      questionId: "q-1",
      kind: "other",
      user_id: "someone-else",
      status: "fixed",
    });
    expect(read).toEqual({
      questionId: "q-1",
      kind: "other",
      note: null,
      attemptId: null,
    });
  });

  it("counts characters, not UTF-16 units, at the limits", () => {
    // 40 characters of Devanagari-plus-emoji that are more than 40 UTF-16 units
    const longId = "😀".repeat(MAX_QUESTION_ID);
    expect(readReport({ questionId: longId, kind: "typo" })).not.toBeNull();
    expect(readReport({ questionId: longId + "x", kind: "typo" })).toBeNull();
    const longNote = "😀".repeat(MAX_NOTE);
    expect(
      readReport({ questionId: "q", kind: "typo", note: longNote }),
    ).not.toBeNull();
    expect(
      readReport({ questionId: "q", kind: "typo", note: longNote + "x" }),
    ).toBeNull();
  });

  it("refuses everything else", () => {
    for (const bad of [
      null,
      undefined,
      "x",
      5,
      [],
      {},
      { kind: "typo" },
      { questionId: "q-1" },
      { questionId: "", kind: "typo" },
      { questionId: "   ", kind: "typo" },
      { questionId: "x".repeat(MAX_QUESTION_ID + 1), kind: "typo" },
      { questionId: 5, kind: "typo" },
      { questionId: "q-1", kind: "Typo" },
      { questionId: "q-1", kind: "bug" },
      { questionId: "q-1", kind: 1 },
      { questionId: "q-1", kind: "typo", note: 5 },
      { questionId: "q-1", kind: "typo", note: ["x"] },
      { questionId: "q-1", kind: "typo", attemptId: "12" },
      { questionId: "q-1", kind: "typo", attemptId: 12 },
      { questionId: "q-1", kind: "typo", attemptId: "" },
    ]) {
      expect(readReport(bad)).toBeNull();
    }
  });
});

describe("reportQuestion", () => {
  it("asks the database with four arguments and nothing else", async () => {
    const calls: Call[] = [];
    const supabase = answering({ data: SAVED }, calls);
    const result = await reportQuestion(supabase, {
      questionId: "q-12",
      kind: "unclear",
      note: "Which year?",
      attemptId: ATTEMPT,
      user_id: "someone-else",
    });
    expect(result.status).toBe(201);
    expect(result.body).toEqual(SAVED);
    expect(calls).toEqual([
      [
        "report_question",
        {
          p_question_id: "q-12",
          p_kind: "unclear",
          p_note: "Which year?",
          p_attempt_id: ATTEMPT,
        },
      ],
    ]);
  });

  it("sends null for a missing note and attempt", async () => {
    const calls: Call[] = [];
    await reportQuestion(answering({ data: SAVED }, calls), {
      questionId: "q-1",
      kind: "typo",
    });
    expect(calls[0]?.[1]).toEqual({
      p_question_id: "q-1",
      p_kind: "typo",
      p_note: null,
      p_attempt_id: null,
    });
  });

  it("is 201 for a new report and 200 when only the note was replaced", async () => {
    const again = await reportQuestion(
      answering({ data: { ...SAVED, created: false } }),
      { questionId: "q-1", kind: "typo" },
    );
    expect(again.status).toBe(200);
    expect(again.body).toEqual({ ...SAVED, created: false });
  });

  it("is 400 bad_input for a bad body and never calls the database", async () => {
    const calls: Call[] = [];
    const supabase = answering({ data: SAVED }, calls);
    for (const bad of [
      null,
      {},
      { questionId: "q-1" },
      { questionId: "q-1", kind: "bug" },
      { questionId: "q-1", kind: "typo", attemptId: "nope" },
    ]) {
      const result = await reportQuestion(supabase, bad);
      expect(result.status).toBe(400);
      expect(body(result)).toEqual({ error: "bad_input" });
    }
    expect(calls).toHaveLength(0);
  });

  it("keeps only id and created from the reply", async () => {
    const result = await reportQuestion(
      answering({ data: { ...SAVED, user_id: "u", leaked: "x" } }),
      { questionId: "q-1", kind: "typo" },
    );
    expect(result.body).toEqual(SAVED);
  });

  it("is 502 when the reply is not what the function returns", async () => {
    for (const data of [
      null,
      "x",
      {},
      { id: "", created: true },
      { id: 5, created: true },
      { id: SAVED.id, created: "yes" },
      { id: SAVED.id },
    ]) {
      const result = await reportQuestion(answering({ data }), {
        questionId: "q-1",
        kind: "typo",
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
        { message: "permission denied for function report_question" },
        401,
        "not_signed_in",
      ],
      [{ message: "not_signed_in" }, 401, "not_signed_in"],
      [{ message: "bad_input" }, 400, "bad_input"],
      [{ message: "not_found" }, 404, "not_found"],
      [{ message: "rate_limited" }, 429, "rate_limited"],
      [{ message: "connection reset by peer" }, 502, "server_error"],
    ];
    for (const [error, status, code] of cases) {
      const result = await reportQuestion(answering({ error }), {
        questionId: "q-1",
        kind: "typo",
      });
      expect(result.status).toBe(status);
      expect(body(result)).toEqual({ error: code });
    }
  });

  it("does not pass an unknown database message on to the browser", async () => {
    const result = await reportQuestion(
      answering({
        error: { message: 'relation "public.question_reports" is broken' },
      }),
      { questionId: "q-1", kind: "typo" },
    );
    expect(JSON.stringify(result.body)).not.toContain("relation");
  });
});

describe("reportWriteGuard", () => {
  it("caps the body at 4 KB and the rate at 10 a minute per key", () => {
    expect(reportWriteGuard.maxBytes).toBe(REPORT_MAX_BYTES);
    expect(REPORT_MAX_BYTES).toBe(4096);
    const key = `test-${Math.random()}`;
    const hits = Array.from({ length: 11 }, () =>
      reportWriteGuard.limiter.hit(key),
    );
    expect(hits.slice(0, 10).every((hit) => hit.ok)).toBe(true);
    expect(hits[10]?.ok).toBe(false);
  });
});
