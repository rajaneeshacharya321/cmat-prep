import { deleteGuard, accountKey, deleteMyData } from "@/lib/account-data";
import { guardWrite, withStudent } from "@/lib/attempts-route";

// Erases the signed-in student's own sheets, profile and attempts (and consent
// history, once that migration is applied). POST /api/account/delete with the
// body {"confirm": "delete my data"}; anything else is 400 bad_input before the
// database is called. 503 without Supabase keys, 401 signed out, 413 over 1 KB,
// 429 past 3 a minute per address. Answers with how many rows went. It does not
// remove the sign-in account itself (docs/BACKEND-DATA.md). Never cached.
export async function POST(request: Request) {
  const guarded = await guardWrite(request, accountKey(request), deleteGuard);
  if ("reply" in guarded) return guarded.reply;
  return withStudent(
    (supabase) => deleteMyData(supabase, guarded.body),
    request,
  );
}
