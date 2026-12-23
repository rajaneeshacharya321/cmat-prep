import { NextResponse } from "next/server";

import { healthBody } from "@/lib/server-env";

// Readiness probe: is the server up, and are accounts on. No key, address or
// other setting is ever in the body, and nothing is cached. (Cache Components
// is on, so a GET handler runs per request and no `dynamic` export is allowed.
// The two NEXT_PUBLIC_ settings are inlined by the build: change them and
// rebuild.)
export function GET(): NextResponse {
  return NextResponse.json(healthBody(), {
    status: 200,
    headers: { "Cache-Control": "no-store" },
  });
}
