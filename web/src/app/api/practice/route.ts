import { NextResponse } from "next/server";

import { guardWrite, withStudent } from "@/lib/attempts-route";
import {
  checkAnswer,
  getQuestions,
  listSections,
  practiceLimiter,
} from "@/lib/practice-api";
import { testsKey } from "@/lib/tests-api";

function limited(request: Request): NextResponse | null {
  const hit = practiceLimiter.hit(testsKey(request));
  if (hit.ok) return null;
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

// GET /api/practice lists sections; with ?count= it returns a set (no keys).
export async function GET(request: Request) {
  const stop = limited(request);
  if (stop) return stop;
  const query = new URL(request.url).searchParams;
  const count = Number(query.get("count"));
  return withStudent(
    (supabase) =>
      query.has("count")
        ? getQuestions(
            supabase,
            query.get("section"),
            Number.isInteger(count) ? count : 10,
          )
        : listSections(supabase),
    request,
  );
}

// POST /api/practice marks one answer and returns its key and explanation.
export async function POST(request: Request) {
  // Refuses another site (403), too many calls and a large body first.
  const guarded = await guardWrite(request, testsKey(request), {
    limiter: practiceLimiter,
    maxBytes: 1000,
  });
  if ("reply" in guarded) return guarded.reply;
  return withStudent(
    (supabase) => checkAnswer(supabase, guarded.body),
    request,
  );
}
