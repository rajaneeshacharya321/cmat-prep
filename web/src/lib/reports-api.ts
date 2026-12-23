// A student's report about a question (queue task t53, plan in docs/T-053.md).
// Plain functions over a Supabase client, like bookmarks-api.ts: the route file
// only reads the request and hands it here, so everything below is tested with a
// fake client. The database does the real work (report_question in
// 20261220001000_question_reports.sql): signed in only, the question must be in a
// test the student has an attempt on, one open report per question and kind, at
// most 20 new reports in 24 hours. The parser keeps only the four listed fields
// and the reply keeps only {id, created}.

import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

import type { ApiResult } from "./attempts-api";
import { createLimiter } from "./rate-limit";
import { hasNul, isUuid } from "./route-input";

// The same envelope as the other routes: {error: code}.
const reply = (status: number, error: string): ApiResult => ({
  status,
  body: { error },
});

export const MAX_QUESTION_ID = 40;
export const MAX_NOTE = 1000;
export const REPORT_KINDS = [
  "wrong_answer",
  "typo",
  "unclear",
  "other",
] as const;
export type ReportKind = (typeof REPORT_KINDS)[number];

export type ReportInput = {
  questionId: string;
  kind: ReportKind;
  note: string | null;
  attemptId: string | null;
};

// Counted in characters, like Postgres char_length (not UTF-16 units).
const chars = (text: string) => Array.from(text).length;

// {"questionId": "q-12", "kind": "typo", "note": "...", "attemptId": "<uuid>"}, or
// null when the body is anything else. Text is trimmed as the database trims it;
// a note that is empty after trimming is no note; null or a missing note or
// attemptId is fine; fields not listed here are dropped.
export function readReport(body: unknown): ReportInput | null {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return null;
  }
  const { questionId, kind, note, attemptId } = body as Record<string, unknown>;

  if (typeof questionId !== "string") return null;
  const id = questionId.trim();
  if (chars(id) < 1 || chars(id) > MAX_QUESTION_ID) return null;
  if (hasNul(id)) return null;

  if (typeof kind !== "string") return null;
  if (!(REPORT_KINDS as readonly string[]).includes(kind)) return null;

  let cleanNote: string | null = null;
  if (note !== undefined && note !== null) {
    if (typeof note !== "string") return null;
    const trimmed = note.trim();
    if (chars(trimmed) > MAX_NOTE || hasNul(trimmed)) return null;
    cleanNote = trimmed === "" ? null : trimmed;
  }

  let cleanAttempt: string | null = null;
  if (attemptId !== undefined && attemptId !== null) {
    if (!isUuid(attemptId)) return null;
    cleanAttempt = attemptId;
  }

  return {
    questionId: id,
    kind: kind as ReportKind,
    note: cleanNote,
    attemptId: cleanAttempt,
  };
}

const savedSchema = z.object({
  id: z.string().min(1),
  created: z.boolean(),
});

// The database raises its own words. A signed-out visitor is stopped earlier by
// Postgres (permission denied, 42501): report_question is for `authenticated`
// only. not_found covers a question the student was never given, on purpose the
// same answer as a question that does not exist.
function fault(error: { message?: string; code?: string }): ApiResult {
  const text = error.message ?? "";
  if (error.code === "42501" || /permission denied/i.test(text)) {
    return reply(401, "not_signed_in");
  }
  if (text.includes("not_signed_in")) return reply(401, "not_signed_in");
  if (text.includes("bad_input")) return reply(400, "bad_input");
  if (text.includes("not_found")) return reply(404, "not_found");
  if (text.includes("rate_limited")) return reply(429, "rate_limited");
  return reply(502, "server_error");
}

export async function reportQuestion(
  supabase: SupabaseClient,
  body: unknown,
): Promise<ApiResult> {
  const report = readReport(body);
  if (report === null) return reply(400, "bad_input");
  const { data, error } = await supabase.rpc("report_question", {
    p_question_id: report.questionId,
    p_kind: report.kind,
    p_note: report.note,
    p_attempt_id: report.attemptId,
  });
  if (error) return fault(error);
  const parsed = savedSchema.safeParse(data);
  if (!parsed.success) return reply(502, "server_error");
  // 201 for a new report, 200 when the same report only got a new note.
  return {
    status: parsed.data.created ? 201 : 200,
    body: parsed.data,
  };
}

// In memory and best effort, like the other limits. Reports are rare: 10 a
// minute per address is far above a real rhythm (the database stops a student at
// 20 new reports a day). The body is a few hundred bytes, so 4 KB is generous.
export const REPORT_MAX_BYTES = 4 * 1024;
export const reportWriteGuard = {
  limiter: createLimiter(10, 60_000),
  maxBytes: REPORT_MAX_BYTES,
};
