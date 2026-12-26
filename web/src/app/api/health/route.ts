import { NextResponse } from "next/server";

import { healthBody } from "@/lib/server-env";

// Public liveness/configuration probe: the handler responds and reports only
// whether account configuration is present. It does not test Supabase or other
// dependency readiness. No key, address or other setting is ever in the body,
// and nothing is cached. (Cache Components is on, so a GET handler runs per
// request and no `dynamic` export is allowed. The two NEXT_PUBLIC_ settings
// are inlined by the build: change them and rebuild.)
export function GET(): NextResponse {
  return NextResponse.json(healthBody(), {
    status: 200,
    headers: { "Cache-Control": "no-store" },
  });
}

export function HEAD(): Response {
  return new Response(null, {
    status: 200,
    headers: { "Cache-Control": "no-store" },
  });
}
