import { guardWrite, withStudent } from "@/lib/attempts-route";
import { historyKey } from "@/lib/attempts-history";
import { editorWriteGuard, handleReport, listReports } from "@/lib/editor-api";

// Editors only. GET ?status=open lists the question reports; POST {id, status}
// marks one seen, fixed or rejected.
export async function GET(request: Request) {
  const status = new URL(request.url).searchParams.get("status");
  return withStudent((supabase) => listReports(supabase, status), request);
}

export async function POST(request: Request) {
  const guarded = await guardWrite(
    request,
    historyKey(request),
    editorWriteGuard,
  );
  if ("reply" in guarded) return guarded.reply;
  return withStudent(
    (supabase) => handleReport(supabase, guarded.body),
    request,
  );
}
