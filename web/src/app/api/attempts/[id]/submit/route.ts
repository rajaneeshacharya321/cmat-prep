import { submitAttempt } from "@/lib/attempts-api";
import { guardSubmit, withStudent } from "@/lib/attempts-route";

// Hand the attempt in. The server grades it and returns the review.
// Rate limited and size capped by guardSubmit before anything else runs.
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const guarded = await guardSubmit(request, id);
  if ("reply" in guarded) return guarded.reply;
  return withStudent((supabase) => submitAttempt(supabase, id), request);
}
