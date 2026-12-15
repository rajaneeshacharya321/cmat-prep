import { NextResponse, type NextRequest } from "next/server";

import { authConfig, safeNext } from "@/lib/supabase/config";
import { createServerAuthClient } from "@/lib/supabase/server";

// Supabase sends people back here after Google or an email link, with a code
// to swap for a session. Any failure returns to the sign-in page.
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get("code");
  const next = safeNext(searchParams.get("next"));
  const config = authConfig();

  if (config && code) {
    const supabase = await createServerAuthClient(config);
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(new URL(next, origin));
  }
  return NextResponse.redirect(new URL("/sign-in?error=callback", origin));
}
