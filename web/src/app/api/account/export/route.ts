import { NextResponse } from "next/server";

import {
  accountKey,
  EXPORT_FILENAME,
  exportLimiter,
  exportMyData,
} from "@/lib/account-data";
import { withStudent } from "@/lib/attempts-route";

// The signed-in student's own data as one JSON download: profile, sheets and
// every attempt with the answers they gave. No answer key, explanation or
// question text (docs/BACKEND-DATA.md). GET /api/account/export: 503 without
// Supabase keys, 401 signed out, 429 past 5 a minute per address. Never cached.
export async function GET(request: Request) {
  const hit = exportLimiter.hit(accountKey(request));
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
  const res = await withStudent((supabase) => exportMyData(supabase), request);
  if (res.status === 200) {
    res.headers.set(
      "Content-Disposition",
      `attachment; filename="${EXPORT_FILENAME}"`,
    );
  }
  return res;
}
