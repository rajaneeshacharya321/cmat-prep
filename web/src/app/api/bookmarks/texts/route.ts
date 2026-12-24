import { NextResponse } from "next/server";

import { withStudent } from "@/lib/attempts-route";
import {
  listSavedQuestions,
  savedKey,
  savedLimiter,
} from "@/lib/saved-questions-api";

// The text of the signed-in student's saved questions that they have finished a
// test on: GET /api/bookmarks/texts?id=..&id=.. (1 to 100). Never cached.
export async function GET(request: Request) {
  const hit = savedLimiter.hit(savedKey(request));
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
  const ids = new URL(request.url).searchParams.getAll("id");
  return withStudent((supabase) => listSavedQuestions(supabase, ids), request);
}
