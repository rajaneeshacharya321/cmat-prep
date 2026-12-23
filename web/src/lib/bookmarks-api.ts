// A student's saved questions (queue task t58, plan in docs/BACKEND-BOOKMARKS.md).
// Plain functions over a Supabase client, like attempts-history.ts: the route
// file only reads the request and hands it here, so everything below is tested
// with a fake client. The database does the real work (set_bookmark and
// list_my_bookmarks in 20261220001200_bookmarks.sql): own rows only, a question
// must be in a published test, at most 500 a student. The parsers keep only the
// listed fields, so nothing the server adds later reaches the browser unlisted.

import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

import type { ApiResult } from "./attempts-api";
import {
  CURSOR,
  HISTORY_MAX_LIMIT,
  readBefore,
  readLimit,
} from "./attempts-history";
import { createLimiter } from "./rate-limit";
import { hasNul } from "./route-input";

// The same envelope as the other routes: {error: code}.
const reply = (status: number, error: string): ApiResult => ({
  status,
  body: { error },
});

export const MAX_QUESTION_ID = 80;

// {"questionId": "q-12", "on": true}, or null when the body is anything else.
export function readToggle(
  body: unknown,
): { questionId: string; on: boolean } | null {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return null;
  }
  const { questionId, on } = body as Record<string, unknown>;
  if (typeof questionId !== "string") return null;
  if (questionId.length < 1 || questionId.length > MAX_QUESTION_ID) return null;
  if (hasNul(questionId)) return null;
  if (typeof on !== "boolean") return null;
  return { questionId, on };
}

const savedSchema = z.object({
  bookmarked: z.boolean(),
  count: z.number().int().min(0),
});
const pageSchema = z.object({
  items: z
    .array(
      z.object({
        questionId: z.string().min(1).max(MAX_QUESTION_ID),
        createdAt: z.string().min(1),
      }),
    )
    .max(HISTORY_MAX_LIMIT),
  next: z.string().regex(CURSOR).nullable(),
});
export type BookmarkPage = z.infer<typeof pageSchema>;

// The database raises its own words. A signed-out visitor is stopped earlier by
// Postgres (permission denied, 42501): both functions are for `authenticated`
// only. limit_reached is a full list, not a bad request: 409.
function fault(error: { message?: string; code?: string }): ApiResult {
  const text = error.message ?? "";
  if (error.code === "42501" || /permission denied/i.test(text)) {
    return reply(401, "not_signed_in");
  }
  if (text.includes("not_signed_in")) return reply(401, "not_signed_in");
  if (text.includes("limit_reached")) return reply(409, "limit_reached");
  if (text.includes("bad_input")) return reply(400, "bad_input");
  return reply(502, "server_error");
}

export async function setBookmark(
  supabase: SupabaseClient,
  body: unknown,
): Promise<ApiResult> {
  const toggle = readToggle(body);
  if (toggle === null) return reply(400, "bad_input");
  const { data, error } = await supabase.rpc("set_bookmark", {
    p_question_id: toggle.questionId,
    p_on: toggle.on,
  });
  if (error) return fault(error);
  const parsed = savedSchema.safeParse(data);
  return parsed.success
    ? { status: 200, body: parsed.data }
    : reply(502, "server_error");
}

export async function listBookmarks(
  supabase: SupabaseClient,
  query: { limit: string | null; before: string | null },
): Promise<ApiResult> {
  const limit = readLimit(query.limit);
  const before = readBefore(query.before);
  if (limit === null || before === undefined) return reply(400, "bad_input");

  const { data, error } = await supabase.rpc("list_my_bookmarks", {
    p_limit: limit,
    p_before: before,
  });
  if (error) return fault(error);
  const parsed = pageSchema.safeParse(data);
  return parsed.success
    ? { status: 200, body: parsed.data }
    : reply(502, "server_error");
}

// In memory and best effort, like the other limits. Reading is cheap: 60 lists
// a minute per address. A student ticks bookmarks one at a time: 60 saves a
// minute per address is far above a real rhythm, and the body is a few bytes, so
// 4 KB is generous.
export const bookmarkListLimiter = createLimiter(60, 60_000);
export const BOOKMARK_MAX_BYTES = 4 * 1024;
export const bookmarkWriteGuard = {
  limiter: createLimiter(60, 60_000),
  maxBytes: BOOKMARK_MAX_BYTES,
};
