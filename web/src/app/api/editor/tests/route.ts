import { guardWrite, withStudent } from "@/lib/attempts-route";
import { historyKey } from "@/lib/attempts-history";
import { editorWriteGuard, listTests, saveTest } from "@/lib/editor-api";

// Editors only (docs/BACKEND-EDITOR.md). GET lists the tests, POST creates or
// replaces one, always unpublished.
export async function GET(request: Request) {
  return withStudent(listTests, request);
}

export async function POST(request: Request) {
  const guarded = await guardWrite(
    request,
    historyKey(request),
    editorWriteGuard,
  );
  if ("reply" in guarded) return guarded.reply;
  return withStudent((supabase) => saveTest(supabase, guarded.body), request);
}
