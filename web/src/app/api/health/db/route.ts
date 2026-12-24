import { NextResponse } from "next/server";

import { historyKey } from "@/lib/attempts-history";
import { withStudent } from "@/lib/attempts-route";
import { dbHealth, dbHealthLimiter } from "@/lib/db-health";

// For the uptime monitor. 200 {"db":"ok"}, or 503 with "down" or "not_set_up";
// 503 accounts_off without Supabase keys; 429 past 30 a minute per address.
export async function GET(request: Request) {
  const hit = dbHealthLimiter.hit(historyKey(request));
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
  return withStudent(dbHealth, request);
}
