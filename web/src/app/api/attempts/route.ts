import { startAttempt } from "@/lib/attempts-api";
import { guardStart, withStudent } from "@/lib/attempts-route";

// Start a test, or carry on with the one already open: {"test": "<slug>"}.
// Rate limited and size capped by guardStart before anything else runs.
export async function POST(request: Request) {
  const guarded = await guardStart(request);
  if ("reply" in guarded) return guarded.reply;
  const body = guarded.body;
  const slug =
    typeof body === "object" && body !== null
      ? (body as { test?: unknown }).test
      : undefined;
  return withStudent((supabase) => startAttempt(supabase, slug), request);
}
