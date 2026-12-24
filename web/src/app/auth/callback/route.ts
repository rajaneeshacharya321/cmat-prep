import { NextResponse, type NextRequest } from "next/server";

import { logServerError, requestIdFrom } from "@/lib/server-log";
import { authConfig, redirectTarget, safeNext } from "@/lib/supabase/config";
import { createServerAuthClient } from "@/lib/supabase/server";

// Supabase sends people back here after Google or an email link, with a code
// to swap for a session. Any failure returns to the sign-in page.
export async function GET(request: NextRequest) {
  const res = await answer(request);
  // The answer can carry the session cookies: no cache may keep it.
  res.headers.set("Cache-Control", "private, no-store");
  return res;
}

async function answer(request: NextRequest): Promise<NextResponse> {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get("code");
  const config = authConfig();

  if (config && code) {
    const supabase = await createServerAuthClient(config);
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      return NextResponse.redirect(
        redirectTarget(searchParams.get("next"), origin),
      );
    }
    // Only the error's short code and the request id are logged, never the
    // code from the link, tokens or the error text (server-log.ts).
    logServerError("auth/callback", error, {
      status: 302,
      requestId: requestIdFrom(request),
    });
  }
  // The page asked for goes back too, so trying again still ends up there.
  const back = new URL("/sign-in?error=callback", origin);
  const next = searchParams.get("next");
  if (next !== null) back.searchParams.set("next", safeNext(next));
  return NextResponse.redirect(back);
}
