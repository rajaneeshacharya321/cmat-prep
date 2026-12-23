import { NextResponse } from "next/server";

import { historyKey } from "@/lib/attempts-history";
import { guardWrite, withStudent } from "@/lib/attempts-route";
import {
  consentListLimiter,
  consentWriteGuard,
  listConsents,
  recordConsent,
} from "@/lib/consents-api";

// The signed-in student's consent decisions (docs/BACKEND-CONSENTS.md).
// GET /api/consents: the newest decision of each kind.
// POST /api/consents {"kind": "terms", "version": "v1", "accepted": true}.
// 503 without Supabase keys, 401 signed out, 400 bad input, 409 limit_reached,
// 413 past 1 KB, 429 rate limited. Never cached.
export async function GET(request: Request) {
  const hit = consentListLimiter.hit(historyKey(request));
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
  return withStudent((supabase) => listConsents(supabase), request);
}

export async function POST(request: Request) {
  const guarded = await guardWrite(
    request,
    historyKey(request),
    consentWriteGuard,
  );
  if ("reply" in guarded) return guarded.reply;
  return withStudent(
    (supabase) => recordConsent(supabase, guarded.body),
    request,
  );
}
