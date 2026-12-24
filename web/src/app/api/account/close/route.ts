import { accountKey, closeGuard, closeMyAccount } from "@/lib/account-data";
import { guardWrite, withStudent } from "@/lib/attempts-route";

// Closes the signed-in student's account: their data and their sign-in (T-219).
// POST with the body {"confirm": "close my account"}; anything else is 400
// before the database is called. 403 from another site, 503 without Supabase
// keys, 401 signed out, 413 over 1 KB, 429 past 3 a minute per address.
export async function POST(request: Request) {
  const guarded = await guardWrite(request, accountKey(request), closeGuard);
  if ("reply" in guarded) return guarded.reply;
  return withStudent(
    (supabase) => closeMyAccount(supabase, guarded.body),
    request,
  );
}
