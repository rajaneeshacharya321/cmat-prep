// Does the database answer? For the uptime monitor (T-020): one call that any
// visitor may make, list_notices, and only a word about how it went. No error
// text, address or key is ever in the answer.
import type { SupabaseClient } from "@supabase/supabase-js";

import type { ApiResult } from "./attempts-api";
import { createLimiter } from "./rate-limit";

// A monitor asks once a minute or so.
export const dbHealthLimiter = createLimiter(30, 60_000);

export async function dbHealth(supabase: SupabaseClient): Promise<ApiResult> {
  const { error } = await supabase.rpc("list_notices");
  if (!error) return { status: 200, body: { db: "ok" } };
  // No such function: the migrations have not all been run.
  const db = error.code === "PGRST202" ? "not_set_up" : "down";
  return { status: 503, body: { db } };
}
