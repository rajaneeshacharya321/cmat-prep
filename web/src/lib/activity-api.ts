// The student's daily activity and streaks (queue task t57, SQL in
// 20261220001100_my_activity.sql, docs/BACKEND-ACTIVITY.md). Plain functions
// over a Supabase client, like attempts-history.ts: the route file only reads
// the request and hands it here, so everything below is tested with a fake
// client. The database returns counts only; the parser below keeps just the
// listed fields.

import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

import type { ApiResult } from "./attempts-api";
import { createLimiter } from "./rate-limit";

export const ACTIVITY_DEFAULT_DAYS = 30;
export const ACTIVITY_MAX_DAYS = 366;
// Nepal, UTC+5:45: the day a student in Nepal sees.
export const ACTIVITY_DEFAULT_OFFSET = 345;
export const ACTIVITY_MAX_OFFSET = 840;

// The same envelope as the other attempt routes: {error: code}.
const reply = (status: number, error: string): ApiResult => ({
  status,
  body: { error },
});

const DAY = /^\d{4}-\d{2}-\d{2}$/;

const dayItem = z.object({
  day: z.string().regex(DAY),
  minutes: z.number().int().min(0),
  questions: z.number().int().min(0),
  attempts: z.number().int().min(0),
});

const activitySchema = z.object({
  today: z.string().regex(DAY),
  days: z.array(dayItem).max(ACTIVITY_MAX_DAYS),
  currentStreak: z.number().int().min(0),
  longestStreak: z.number().int().min(0),
});
export type Activity = z.infer<typeof activitySchema>;

export function parseActivity(raw: unknown): Activity | null {
  const parsed = activitySchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

// ?days= is a whole number from 1 to 366 (default 30). Text such as "5abc",
// "1e1", " 5" or "5.0" is refused rather than guessed at.
export function readDays(raw: string | null): number | null {
  if (raw === null) return ACTIVITY_DEFAULT_DAYS;
  if (!/^[1-9][0-9]{0,2}$/.test(raw)) return null;
  const value = Number(raw);
  return value <= ACTIVITY_MAX_DAYS ? value : null;
}

// ?offset= is minutes east of UTC, a whole number from -840 to 840 (default 345).
// A "+" in a query string arrives as a space, so only an optional "-" is allowed.
export function readOffset(raw: string | null): number | null {
  if (raw === null) return ACTIVITY_DEFAULT_OFFSET;
  if (!/^(0|-?[1-9][0-9]{0,2})$/.test(raw)) return null;
  const value = Number(raw);
  return Math.abs(value) <= ACTIVITY_MAX_OFFSET ? value : null;
}

// A signed-out visitor is stopped by Postgres (permission denied, 42501): the
// function is for `authenticated` only.
function fault(error: { message?: string; code?: string }): ApiResult {
  const text = error.message ?? "";
  if (error.code === "42501" || /permission denied/i.test(text)) {
    return reply(401, "not_signed_in");
  }
  if (text.includes("not_signed_in")) return reply(401, "not_signed_in");
  if (text.includes("bad_input")) return reply(400, "bad_input");
  return reply(502, "server_error");
}

export async function getActivity(
  supabase: SupabaseClient,
  query: { days: string | null; offset: string | null },
): Promise<ApiResult> {
  const days = readDays(query.days);
  const offset = readOffset(query.offset);
  if (days === null || offset === null) return reply(400, "bad_input");

  const { data, error } = await supabase.rpc("my_activity", {
    p_days: days,
    p_utc_offset_minutes: offset,
  });
  if (error) return fault(error);
  const activity = parseActivity(data);
  return activity === null
    ? reply(502, "server_error")
    : { status: 200, body: activity };
}

// 60 reads a minute per address, in memory and best effort, like history.
export const activityLimiter = createLimiter(60, 60_000);

export function activityKey(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  return forwarded?.split(",")[0]?.trim() || "unknown";
}
