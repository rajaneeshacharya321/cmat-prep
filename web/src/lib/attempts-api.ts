// The attempt calls a student makes during a test, as plain functions over a
// Supabase client (T-051, T-053). The route files in app/api/attempts only read
// the request and hand it here, so everything below is tested with a fake
// client. The database refuses anything it should; these checks only give a
// clear 400 sooner and make sure what comes back is an attempt.

import type { SupabaseClient } from "@supabase/supabase-js";

import { parseAttemptView, parseSaveResult } from "./attempt-run";
import {
  fail as reply,
  isSlug,
  isUuid,
  readAnswers,
  readPosition,
  type ApiResult,
} from "./route-input";

export type { ApiResult };
export { readAnswers };

const FAULTS: Record<string, number> = {
  not_signed_in: 401,
  not_found: 404,
  bad_input: 400,
  too_many_attempts: 429,
  test_expired: 409,
  // save_answers keeps 20,000 changes per attempt; trying again cannot help.
  too_many_operations: 409,
};

// The database raises its own words (not_signed_in, not_found, bad_input). A
// signed-out visitor never gets that far: the migration gives the four functions
// to `authenticated` only, so Postgres refuses the call first (42501, permission
// denied). For these functions that always means no one is signed in. Any other
// failure is ours or the network's and says nothing of the cause.
function fault(error: { message?: string; code?: string } | null): ApiResult {
  const text = error?.message ?? "";
  if (error?.code === "42501" || /permission denied/i.test(text)) {
    return reply(401, "not_signed_in");
  }
  for (const [code, status] of Object.entries(FAULTS)) {
    if (text.includes(code)) return reply(status, code);
  }
  return reply(502, "server_error");
}

async function run(
  supabase: SupabaseClient,
  name: string,
  args: Record<string, unknown>,
  read: (data: unknown) => unknown,
): Promise<ApiResult> {
  const { data, error } = await supabase.rpc(name, args);
  if (error) return fault(error);
  const body = read(data);
  return body === null ? reply(502, "server_error") : { status: 200, body };
}

export async function startAttempt(
  supabase: SupabaseClient,
  slug: unknown,
): Promise<ApiResult> {
  if (!isSlug(slug)) {
    return reply(400, "bad_input");
  }
  return await run(
    supabase,
    "start_attempt",
    { p_slug: slug },
    parseAttemptView,
  );
}

export async function getAttempt(
  supabase: SupabaseClient,
  id: string,
): Promise<ApiResult> {
  if (!isUuid(id)) return reply(404, "not_found");
  return await run(supabase, "get_attempt", { p_id: id }, parseAttemptView);
}

export async function submitAttempt(
  supabase: SupabaseClient,
  id: string,
): Promise<ApiResult> {
  if (!isUuid(id)) return reply(404, "not_found");
  return await run(supabase, "submit_attempt", { p_id: id }, parseAttemptView);
}

export async function setAttemptPosition(
  supabase: SupabaseClient,
  id: string,
  body: unknown,
): Promise<ApiResult> {
  if (!isUuid(id)) return reply(404, "not_found");
  const position = readPosition(body);
  if (position === null) return reply(400, "bad_input");
  return run(
    supabase,
    "set_attempt_position",
    { p_id: id, p_position: position },
    parseAttemptView,
  );
}

export async function saveAnswers(
  supabase: SupabaseClient,
  id: string,
  body: unknown,
): Promise<ApiResult> {
  if (!isUuid(id)) return reply(404, "not_found");
  const answers = readAnswers(body);
  if (answers === null) return reply(400, "bad_input");
  return run(
    supabase,
    "save_answers",
    { p_id: id, p_answers: answers },
    parseSaveResult,
  );
}
