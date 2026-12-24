// Per-question results for editors (SQL in 20261224000900_question_stats.sql).
// The database decides who is an editor; this passes the request on.

import type { SupabaseClient } from "@supabase/supabase-js";

import { run } from "./editor-api";
import { fail, isSlug } from "./route-input";

export async function questionStats(supabase: SupabaseClient, slug: string) {
  if (!isSlug(slug)) return fail(404, "not_found");
  return run(supabase, "editor_question_stats", { p_slug: slug });
}
