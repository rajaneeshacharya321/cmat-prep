// A student's own data: download it, delete it (queue task t49; SQL in
// 20261220000500_export_delete_my_data.sql, notes in docs/BACKEND-DATA.md,
// plan in docs/T-049.md). Plain functions over a Supabase client, like
// activity-api.ts: the route files only read the request and hand it here, so
// everything below is tested with a fake client. Neither function takes a user
// id: the database functions use the caller's own session, so there is no way to
// name somebody else.

import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

import { CLOSE_CONFIRMATION, DELETE_CONFIRMATION } from "./account-words";
import type { ApiResult } from "./attempts-api";
import { createLimiter } from "./rate-limit";

export { DELETE_CONFIRMATION, EXPORT_FILENAME } from "./account-words";

// The same envelope as the other routes: {error: code}.
const reply = (status: number, error: string): ApiResult => ({
  status,
  body: { error },
});

// export_my_data() builds this document on the server (profile, sheets,
// attempts with the answers the student gave; no key, stem or option). Only its
// outline is checked here: a reply that is not that shape is a server fault, not
// something to hand to a student as their data.
const exportSchema = z
  .object({
    exportedAt: z.string().min(1),
    profile: z.unknown(),
    sheets: z.array(z.unknown()),
    attempts: z.array(z.unknown()),
  })
  .passthrough();

const count = z.number().int().min(0);
// The first version of delete_my_data() (20261220000500) reports four counts; the
// one in 20261220001100_consents.sql adds `consents`. Both are accepted, so the
// route works before and after that migration is applied.
const deleteSchema = z.object({
  deleted: z.object({
    attempts: count,
    answers: count,
    sheets: count,
    profile: count,
    consents: count.optional(),
    // added by 20261221000000_export_delete_all.sql
    bookmarks: count.optional(),
    reports: count.optional(),
    // added by 20261224001000_mistake_notebooks.sql
    notebook: count.optional(),
    // added by 20261226000100_practice_mistakes.sql
    practice: count.optional(),
  }),
});
export type DeleteReceipt = z.infer<typeof deleteSchema>;

// A signed-out visitor is stopped by Postgres (permission denied, 42501): both
// functions are for `authenticated` only.
function fault(error: { message?: string; code?: string }): ApiResult {
  const text = error.message ?? "";
  if (error.code === "42501" || /permission denied/i.test(text)) {
    return reply(401, "not_signed_in");
  }
  if (text.includes("not_signed_in")) return reply(401, "not_signed_in");
  return reply(502, "server_error");
}

export async function exportMyData(
  supabase: SupabaseClient,
): Promise<ApiResult> {
  const { data, error } = await supabase.rpc("export_my_data");
  if (error) return fault(error);
  const parsed = exportSchema.safeParse(data);
  return parsed.success
    ? { status: 200, body: parsed.data }
    : reply(502, "server_error");
}

// The body must be exactly the confirmation, checked before any database call.
export function isConfirmed(body: unknown): boolean {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return false;
  }
  return (body as Record<string, unknown>).confirm === DELETE_CONFIRMATION;
}

export async function deleteMyData(
  supabase: SupabaseClient,
  body: unknown,
): Promise<ApiResult> {
  if (!isConfirmed(body)) return reply(400, "bad_input");
  const { data, error } = await supabase.rpc("delete_my_data");
  if (error) return fault(error);
  const parsed = deleteSchema.safeParse(data);
  return parsed.success
    ? { status: 200, body: parsed.data }
    : reply(502, "server_error");
}

// Removes the data and then the sign-in itself (T-219). Once the database says
// so, the session cookies are cleared here: the account they name is gone. A
// failed sign-out does not undo the close, so it is not reported.
export async function closeMyAccount(
  supabase: SupabaseClient,
  body: unknown,
): Promise<ApiResult> {
  const confirm = (body as { confirm?: unknown } | null)?.confirm;
  if (confirm !== CLOSE_CONFIRMATION) return reply(400, "bad_input");
  const { data, error } = await supabase.rpc("delete_my_account");
  if (error) return fault(error);
  if ((data as { closed?: unknown } | null)?.closed !== true) {
    return reply(502, "server_error");
  }
  try {
    await supabase.auth.signOut({ scope: "local" });
  } catch {
    // The account is closed either way.
  }
  return { status: 200, body: { closed: true } };
}

export const closeGuard = {
  limiter: createLimiter(3, 60_000),
  maxBytes: 1024,
};

// In memory and best effort, like the other limits. An export reads every row
// of one student, so 5 a minute per address is far above a real download; a
// delete is a once-ever action, 3 a minute covers a retry on a bad connection.
export const exportLimiter = createLimiter(5, 60_000);
export const DELETE_MAX_BYTES = 1024;
export const deleteGuard = {
  limiter: createLimiter(3, 60_000),
  maxBytes: DELETE_MAX_BYTES,
};

export function accountKey(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  return forwarded?.split(",")[0]?.trim() || "unknown";
}
