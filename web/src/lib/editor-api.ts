// The editor's calls (T-197 box G, docs/BACKEND-EDITOR.md). The database decides
// who is an editor; these only pass the request on and name the answer.
import type { SupabaseClient } from "@supabase/supabase-js";

import { createLimiter } from "./rate-limit";
import { fail, isSlug, isUuid, type ApiResult } from "./route-input";

// A 500-question test with explanations fits well inside 1 MB.
export const editorWriteGuard = {
  limiter: createLimiter(30, 60_000),
  maxBytes: 1024 * 1024,
};

const FAULTS: Record<string, number> = {
  not_signed_in: 401,
  not_editor: 403,
  editor_mfa_required: 403,
  not_found: 404,
  bad_input: 400,
  test_has_attempts: 409,
  test_expired: 409,
  test_published: 409,
  test_not_published: 409,
  too_many_notices: 409,
};

const REPORT_STATUSES = ["open", "seen", "fixed", "rejected"];

export async function run(
  supabase: SupabaseClient,
  name: string,
  args: Record<string, unknown> = {},
): Promise<ApiResult> {
  const { data, error } = await supabase.rpc(name, args);
  if (!error) return { status: 200, body: data };
  // Postgres refuses a signed-out caller before the function can say so.
  if (error.code === "42501") return fail(401, "not_signed_in");
  // PostgREST has no such function: the editor migration is not applied yet.
  if (error.code === "PGRST202") return fail(503, "not_set_up");
  for (const [code, status] of Object.entries(FAULTS)) {
    if (error.message?.includes(code)) return fail(status, code);
  }
  // Class 22 is "data exception": text or a number Postgres cannot read.
  if (error.code?.startsWith("22")) return fail(400, "bad_input");
  return fail(502, "server_error");
}

const asObject = (body: unknown) =>
  typeof body === "object" && body !== null && !Array.isArray(body)
    ? (body as Record<string, unknown>)
    : null;

export function listTests(supabase: SupabaseClient) {
  return run(supabase, "editor_list_tests");
}

export async function getTest(supabase: SupabaseClient, slug: string) {
  if (!isSlug(slug)) return fail(404, "not_found");
  return run(supabase, "editor_get_test", { p_slug: slug });
}

export async function saveTest(supabase: SupabaseClient, body: unknown) {
  const test = asObject(body);
  if (test === null) return fail(400, "bad_input");
  return run(supabase, "editor_save_test", { p_test: test });
}

// POST on one test: {"delete": true} removes it, anything else publishes or
// withdraws it.
export async function changeTest(
  supabase: SupabaseClient,
  slug: string,
  body: unknown,
) {
  const inPractice = asObject(body)?.inPractice;
  if (typeof inPractice === "boolean") {
    if (!isSlug(slug)) return fail(404, "not_found");
    return run(supabase, "editor_set_practice", {
      p_slug: slug,
      p_on: inPractice,
    });
  }
  if (asObject(body)?.delete !== true)
    return setPublished(supabase, slug, body);
  if (!isSlug(slug)) return fail(404, "not_found");
  return run(supabase, "editor_delete_test", { p_slug: slug });
}

export async function setPublished(
  supabase: SupabaseClient,
  slug: string,
  body: unknown,
) {
  if (!isSlug(slug)) return fail(404, "not_found");
  const published = asObject(body)?.published;
  if (typeof published !== "boolean") return fail(400, "bad_input");
  return run(supabase, "editor_set_published", {
    p_slug: slug,
    p_published: published,
  });
}

export async function listReports(
  supabase: SupabaseClient,
  status: string | null,
) {
  const wanted = status ?? "open";
  if (!REPORT_STATUSES.includes(wanted)) return fail(400, "bad_input");
  return run(supabase, "editor_list_reports", { p_status: wanted });
}

export async function handleReport(supabase: SupabaseClient, body: unknown) {
  const input = asObject(body);
  const id = input?.id;
  const status = input?.status;
  if (typeof id !== "string" || !isUuid(id) || typeof status !== "string") {
    return fail(400, "bad_input");
  }
  return run(supabase, "editor_handle_report", {
    p_id: id,
    p_status: status,
  });
}
