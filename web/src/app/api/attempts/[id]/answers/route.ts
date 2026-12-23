import { saveAnswers } from "@/lib/attempts-api";
import { guardSave, withStudent } from "@/lib/attempts-route";

// Save answers: {"answers": [{"position", "chosen", "flagged", "seq"}]}.
// Rate limited and size capped by guardSave before anything else runs.
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const guarded = await guardSave(request, id);
  if ("reply" in guarded) return guarded.reply;
  return withStudent(
    (supabase) => saveAnswers(supabase, id, guarded.body),
    request,
  );
}
