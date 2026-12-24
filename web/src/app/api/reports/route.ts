import { NextResponse } from "next/server";

import { guardWrite, withStudent } from "@/lib/attempts-route";
import { historyKey } from "@/lib/attempts-history";
import { listMyReports, myReportsLimiter } from "@/lib/my-reports";
import { reportQuestion, reportWriteGuard } from "@/lib/reports-api";

// A signed-in student reports a question (docs/BACKEND-REPORTS.md, docs/T-053.md).
// POST /api/reports {"questionId": "q-12", "kind": "wrong_answer" | "typo" |
// "unclear" | "other", "note": "optional, up to 1000 characters", "attemptId":
// "optional uuid of the student's own attempt"}.
// 201 {id, created: true} for a new report, 200 {id, created: false} when the same
// open report only got a new note. 503 without Supabase keys, 401 signed out, 400
// bad input, 404 not_found (a question the student was never given), 413 past
// 4 KB, 429 past 10 a minute per address or 20 new reports in 24 hours for the
// student. Never cached. The editor queue is not on this route: it is for the
// server only (list_question_reports, handle_question_report).
export async function POST(request: Request) {
  const guarded = await guardWrite(
    request,
    historyKey(request),
    reportWriteGuard,
  );
  if ("reply" in guarded) return guarded.reply;
  return withStudent(
    (supabase) => reportQuestion(supabase, guarded.body),
    request,
  );
}

// The student's own 50 newest reports and what became of them (t401).
export async function GET(request: Request) {
  const hit = myReportsLimiter.hit(historyKey(request));
  if (!hit.ok) {
    return NextResponse.json(
      { error: "rate_limited" },
      {
        status: 429,
        headers: {
          "Cache-Control": "no-store",
          "Retry-After": String(hit.retryAfter),
        },
      },
    );
  }
  return withStudent(listMyReports, request);
}
