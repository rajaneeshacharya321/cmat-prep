import { guardWrite, withStudent } from "@/lib/attempts-route";
import { historyKey } from "@/lib/attempts-history";
import {
  changeNotice,
  listAllNotices,
  noticeWriteGuard,
} from "@/lib/notices-api";

// Editors only. GET lists every notice; POST saves one, or {"delete": id}.
export async function GET(request: Request) {
  return withStudent(listAllNotices, request);
}

export async function POST(request: Request) {
  const guarded = await guardWrite(
    request,
    historyKey(request),
    noticeWriteGuard,
  );
  if ("reply" in guarded) return guarded.reply;
  return withStudent(
    (supabase) => changeNotice(supabase, guarded.body),
    request,
  );
}
