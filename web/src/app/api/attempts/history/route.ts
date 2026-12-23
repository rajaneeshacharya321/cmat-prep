import { NextResponse } from "next/server";

import {
  historyKey,
  historyLimiter,
  listHistory,
} from "@/lib/attempts-history";
import { withStudent } from "@/lib/attempts-route";

// The signed-in student's own past attempts, newest first, a page at a time:
// GET /api/attempts/history?limit=20&before=<next from the last page>.
// No question, answer or key is in it; one attempt is reviewed through
// GET /api/attempts/<id>. 503 without Supabase keys, 401 signed out, 400 for a
// bad limit or cursor, 429 past 60 a minute per address. Never cached.
export async function GET(request: Request) {
  const hit = historyLimiter.hit(historyKey(request));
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
  const { searchParams } = new URL(request.url);
  return withStudent(
    (supabase) =>
      listHistory(supabase, {
        limit: searchParams.get("limit"),
        before: searchParams.get("before"),
      }),
    request,
  );
}
