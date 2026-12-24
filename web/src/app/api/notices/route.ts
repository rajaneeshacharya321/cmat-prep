import { NextResponse } from "next/server";

import { withStudent } from "@/lib/attempts-route";
import { historyKey } from "@/lib/attempts-history";
import { listNotices, noticeReadLimiter } from "@/lib/notices-api";

// The published notices, for anyone.
export async function GET(request: Request) {
  const hit = noticeReadLimiter.hit(historyKey(request));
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
  return withStudent(listNotices, request);
}
