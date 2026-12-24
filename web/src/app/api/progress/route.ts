import { NextResponse } from "next/server";

import { withStudent } from "@/lib/attempts-route";
import { getProgress, progressKey, progressLimiter } from "@/lib/progress-api";

// The signed-in student's counts per section over finished tests:
// GET /api/progress. 503 without Supabase keys, 401 signed out, 429 past 60 a
// minute per address. Never cached.
export async function GET(request: Request) {
  const hit = progressLimiter.hit(progressKey(request));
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
  return withStudent((supabase) => getProgress(supabase), request);
}
