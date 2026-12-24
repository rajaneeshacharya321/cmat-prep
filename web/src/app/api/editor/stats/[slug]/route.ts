import { historyKey, historyLimiter } from "@/lib/attempts-history";
import { withStudent } from "@/lib/attempts-route";
import { questionStats } from "@/lib/stats-api";
import { NextResponse } from "next/server";

// Editors only. GET: how students answered each question of one test.
type Context = { params: Promise<{ slug: string }> };

export async function GET(request: Request, { params }: Context) {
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
  const { slug } = await params;
  return withStudent((supabase) => questionStats(supabase, slug), request);
}
