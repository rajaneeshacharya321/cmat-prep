// Notices: the public list and the editor's calls (T-038,
// 20261224000800_notices.sql). The database decides who may write and what a
// notice needs; these pass the request on and name the answer.
import type { SupabaseClient } from "@supabase/supabase-js";

import { run } from "./editor-api";
import { createLimiter } from "./rate-limit";
import { fail, isUuid } from "./route-input";

export const noticeReadLimiter = createLimiter(120, 60_000);
export const noticeWriteGuard = {
  limiter: createLimiter(30, 60_000),
  maxBytes: 4 * 1024,
};

export function listNotices(supabase: SupabaseClient) {
  return run(supabase, "list_notices");
}

export function listAllNotices(supabase: SupabaseClient) {
  return run(supabase, "editor_list_notices");
}

// {"delete": "<id>"} removes one; anything else is a notice to save.
export async function changeNotice(supabase: SupabaseClient, body: unknown) {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return fail(400, "bad_input");
  }
  if ("delete" in body) {
    const id = body.delete;
    if (typeof id !== "string" || !isUuid(id)) return fail(400, "bad_input");
    return run(supabase, "editor_delete_notice", { p_id: id });
  }
  return run(supabase, "editor_save_notice", { p_notice: body });
}
