import { guardWrite, withStudent } from "@/lib/attempts-route";
import { historyKey } from "@/lib/attempts-history";
import { changeTest, editorWriteGuard, getTest } from "@/lib/editor-api";

// Editors only. GET reads one test with its answers; POST {"published": true}
// publishes or withdraws it, and {"delete": true} removes an untaken one.
type Context = { params: Promise<{ slug: string }> };

export async function GET(request: Request, { params }: Context) {
  const { slug } = await params;
  return withStudent((supabase) => getTest(supabase, slug), request);
}

export async function POST(request: Request, { params }: Context) {
  const guarded = await guardWrite(
    request,
    historyKey(request),
    editorWriteGuard,
  );
  if ("reply" in guarded) return guarded.reply;
  const { slug } = await params;
  return withStudent(
    (supabase) => changeTest(supabase, slug, guarded.body),
    request,
  );
}
