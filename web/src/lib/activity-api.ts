// The student's daily activity and streaks (queue task t57, SQL in
// 20261220001100_my_activity.sql, docs/BACKEND-ACTIVITY.md). Plain functions
// over a Supabase client, like attempts-history.ts: the route file only reads
// the request and hands it here, so everything below is tested with a fake
// client. The database returns counts only; the parser below keeps just the
// listed fields.

import type { SupabaseClient } from "@supabase/supabase-js";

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

type ActivityDay = {
  day: string;
  minutes: number;
  questions: number;
  attempts: number;
};

export type Activity = {
  today: string;
  days: ActivityDay[];
  currentStreak: number;
  longestStreak: number;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isDay = (value: unknown): value is string =>
  typeof value === "string" && DAY.test(value);

const isCount = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= 0;

export function parseActivity(raw: unknown): Activity | null {
  if (
    !isRecord(raw) ||
    !isDay(raw.today) ||
    !Array.isArray(raw.days) ||
    raw.days.length > ACTIVITY_MAX_DAYS ||
    !isCount(raw.currentStreak) ||
    !isCount(raw.longestStreak)
  ) {
    return null;
  }

  const days: ActivityDay[] = [];
  for (const value of raw.days) {
    if (
      !isRecord(value) ||
      !isDay(value.day) ||
      !isCount(value.minutes) ||
      !isCount(value.questions) ||
      !isCount(value.attempts)
    ) {
      return null;
    }
    days.push({
      day: value.day,
      minutes: value.minutes,
      questions: value.questions,
      attempts: value.attempts,
    });
  }

  // Rebuild the response so unexpected fields never reach the browser.
  return {
    today: raw.today,
    days,
    currentStreak: raw.currentStreak,
    longestStreak: raw.longestStreak,
  };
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
