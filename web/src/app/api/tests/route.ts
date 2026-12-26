import { NextResponse } from "next/server";

import { withStudent } from "@/lib/attempts-route";
import { listTests, testsKey, testsLimiter } from "@/lib/tests-api";

// The published tests the signed-in student can start, oldest first, with their
// own attempt count and whether one is open: GET /api/tests. No question,
// option, answer key or explanation is in it. 503 without Supabase keys, 401
// signed out, 429 past 600 a minute per address (a whole lab shares one). Never cached.
export async function GET(request: Request) {
  const hit = testsLimiter.hit(testsKey(request));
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
  return withStudent((supabase) => listTests(supabase), request);
}
