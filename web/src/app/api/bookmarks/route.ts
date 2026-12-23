import { NextResponse } from "next/server";

import { historyKey } from "@/lib/attempts-history";
import { guardWrite, withStudent } from "@/lib/attempts-route";
import {
  bookmarkListLimiter,
  bookmarkWriteGuard,
  listBookmarks,
  setBookmark,
} from "@/lib/bookmarks-api";

// The signed-in student's saved questions (docs/BACKEND-BOOKMARKS.md).
// GET /api/bookmarks?limit=20&before=<next from the last page>: newest first, a
// page at a time; only the question id and the save time are in it.
// POST /api/bookmarks {"questionId": "q-12", "on": true}: save or remove one.
// 503 without Supabase keys, 401 signed out, 400 bad input, 409 limit_reached
// (500 saved already), 413 past 4 KB, 429 past 60 a minute per address. Never
// cached.
export async function GET(request: Request) {
  const hit = bookmarkListLimiter.hit(historyKey(request));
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
      listBookmarks(supabase, {
        limit: searchParams.get("limit"),
        before: searchParams.get("before"),
      }),
    request,
  );
}

export async function POST(request: Request) {
  const guarded = await guardWrite(
    request,
    historyKey(request),
    bookmarkWriteGuard,
  );
  if ("reply" in guarded) return guarded.reply;
  return withStudent(
    (supabase) => setBookmark(supabase, guarded.body),
    request,
  );
}
