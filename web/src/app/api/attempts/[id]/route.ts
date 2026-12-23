import { NextResponse } from "next/server";

import { getAttempt } from "@/lib/attempts-api";
import { withStudent } from "@/lib/attempts-route";
import { historyKey } from "@/lib/attempts-history";
import { createLimiter } from "@/lib/rate-limit";

// A page load or two per attempt is the real use; 120 a minute per address is
// room for a classroom behind one address, not for a script.
const readLimiter = createLimiter(120, 60_000);

// The attempt as its owner may see it: keys and the result only once it is over.
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const hit = readLimiter.hit(historyKey(request));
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
  const { id } = await params;
  return withStudent((supabase) => getAttempt(supabase, id), request);
}
