import { NextResponse } from "next/server";

import { activityKey, activityLimiter, getActivity } from "@/lib/activity-api";
import { withStudent } from "@/lib/attempts-route";

// The signed-in student's own daily activity and streaks:
// GET /api/activity?days=30&offset=345 (days 1..366, offset in minutes east of
// UTC, -840..840; the defaults are 30 days and Nepal's +345). Counts only, no
// question, answer or key. 503 without Supabase keys, 401 signed out, 400 for a
// bad days or offset, 429 past 60 a minute per address. Never cached.
export async function GET(request: Request) {
  const hit = activityLimiter.hit(activityKey(request));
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
      getActivity(supabase, {
        days: searchParams.get("days"),
        offset: searchParams.get("offset"),
      }),
    request,
  );
}
