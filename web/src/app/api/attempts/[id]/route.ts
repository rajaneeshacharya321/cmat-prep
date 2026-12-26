import { NextResponse } from "next/server";

import { getAttempt } from "@/lib/attempts-api";
import { withStudent } from "@/lib/attempts-route";
import { historyKey } from "@/lib/attempts-history";
import { createLimiter } from "@/lib/rate-limit";

// An open test reads itself every 5 s to stay level with the student's other
// devices, and a whole college lab can share one address. So the tight count is
// per attempt, and the address has a high ceiling against a script.
const attemptLimiter = createLimiter(120, 60_000);
const addressLimiter = createLimiter(3000, 60_000);

// The attempt as its owner may see it: keys and the result only once it is over.
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const address = historyKey(request);
  let hit = addressLimiter.hit(address);
  if (hit.ok) hit = attemptLimiter.hit(`${address}:${id}`);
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
  return withStudent((supabase) => getAttempt(supabase, id), request);
}
