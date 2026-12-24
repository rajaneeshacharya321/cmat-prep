import { NextResponse } from "next/server";

import { withStudent } from "@/lib/attempts-route";
import { listMistakes, mistakesKey, mistakesLimiter } from "@/lib/mistakes-api";

// The signed-in student's missed questions from finished tests, newest first:
// GET /api/mistakes?limit=20&offset=0 (limit 1..50, offset 0..5000). 503 without
// Supabase keys, 401 signed out, 400 for a bad query, 429 past 60 a minute per
// address. Never cached.
export async function GET(request: Request) {
  const hit = mistakesLimiter.hit(mistakesKey(request));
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
      listMistakes(supabase, {
        limit: searchParams.get("limit"),
        offset: searchParams.get("offset"),
      }),
    request,
  );
}
