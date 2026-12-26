// A student's list of their own past attempts (queue task t40, plan in
// docs/BACKEND-HISTORY.md). Plain functions over a Supabase client, like
// attempts-api.ts: the route file only reads the request and hands it here, so
// everything below is tested with a fake client. The database does the real
// work (list_my_attempts in 20261220000300_list_my_attempts.sql) and returns
// no question, answer or key; the parser below also keeps only the listed
// fields, so an extra field from the server never reaches the browser.

import type { SupabaseClient } from "@supabase/supabase-js";

import type { AttemptStatus } from "./attempt-run";
import type { ApiResult } from "./attempts-api";
import { createLimiter } from "./rate-limit";

export const HISTORY_DEFAULT_LIMIT = 20;
export const HISTORY_MAX_LIMIT = 100;

// The same envelope as the other attempt routes: {error: code}.
const reply = (status: number, error: string): ApiResult => ({
  status,
  body: { error },
});

// Any 8-4-4-4-12 hex id: zod's own uuid() also checks version bits, which a
// database id made by hand (or by a test) need not have.
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Keep this list aligned with AttemptStatus without importing attempt-run at
// runtime: that module contains the heavier attempt response parser.
const HISTORY_STATUSES = [
  "in_progress",
  "submitted",
  "expired",
] as const satisfies readonly AttemptStatus[];

export type HistoryItem = {
  id: string;
  test: string;
  title: string;
  status: AttemptStatus;
  startedAt: string;
  submittedAt: string | null;
  score: number | null;
  total: number | null;
};

// The "next" cursor is UTC text with microseconds, as the database writes it.
// Only that shape is accepted back, so nothing odd reaches the function (and a
// "+00:00" offset, which a query string would turn into a space, never occurs).
export const CURSOR = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,6})?Z$/;

export type HistoryPage = { items: HistoryItem[]; next: string | null };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isAttemptStatus = (value: unknown): value is AttemptStatus =>
  typeof value === "string" &&
  (HISTORY_STATUSES as readonly string[]).includes(value);

const isNullableString = (value: unknown): value is string | null =>
  value === null || typeof value === "string";

const isNullableNumber = (value: unknown): value is number | null =>
  value === null || (typeof value === "number" && Number.isFinite(value));

const isNullableCount = (value: unknown): value is number | null =>
  value === null ||
  (typeof value === "number" && Number.isInteger(value) && value >= 0);

export function parseHistory(raw: unknown): HistoryPage | null {
  if (
    !isRecord(raw) ||
    !Array.isArray(raw.items) ||
    raw.items.length > HISTORY_MAX_LIMIT ||
    !(
      raw.next === null ||
      (typeof raw.next === "string" && CURSOR.test(raw.next))
    )
  ) {
    return null;
  }

  const items: HistoryItem[] = [];
  for (const value of raw.items) {
    if (
      !isRecord(value) ||
      typeof value.id !== "string" ||
      !ID.test(value.id) ||
      typeof value.test !== "string" ||
      typeof value.title !== "string" ||
      !isAttemptStatus(value.status) ||
      typeof value.startedAt !== "string" ||
      !isNullableString(value.submittedAt) ||
      !isNullableNumber(value.score) ||
      !isNullableCount(value.total)
    ) {
      return null;
    }

    items.push({
      id: value.id,
      test: value.test,
      title: value.title,
      status: value.status,
      startedAt: value.startedAt,
      submittedAt: value.submittedAt,
      score: value.score,
      total: value.total,
    });
  }

  // Rebuild each row so unknown database fields (including keys) are discarded.
  return { items, next: raw.next };
}

// ?limit= is a whole number from 1 to 100 (default 20). Text such as "5abc",
// "1e1", "0x10", " 5" or "5.0" is refused rather than guessed at.
export function readLimit(raw: string | null): number | null {
  if (raw === null) return HISTORY_DEFAULT_LIMIT;
  if (!/^[1-9][0-9]{0,2}$/.test(raw)) return null;
  const value = Number(raw);
  return value <= HISTORY_MAX_LIMIT ? value : null;
}

// ?before= is a cursor and a real moment: the shape alone would let "2026-13-45".
export function readBefore(raw: string | null): string | null | undefined {
  if (raw === null) return null;
  if (!CURSOR.test(raw)) return undefined;
  // Date.parse rolls 30 February over into March, so compare what came back.
  const at = Date.parse(raw);
  if (Number.isNaN(at)) return undefined;
  return new Date(at).toISOString().startsWith(raw.slice(0, 19))
    ? raw
    : undefined;
}

// The database raises its own words. A signed-out visitor is stopped earlier by
// Postgres (permission denied, 42501): the function is for `authenticated` only.
function fault(error: { message?: string; code?: string }): ApiResult {
  const text = error.message ?? "";
  if (error.code === "42501" || /permission denied/i.test(text)) {
    return reply(401, "not_signed_in");
  }
  if (text.includes("not_signed_in")) return reply(401, "not_signed_in");
  if (text.includes("bad_input")) return reply(400, "bad_input");
  return reply(502, "server_error");
}

export async function listHistory(
  supabase: SupabaseClient,
  query: { limit: string | null; before: string | null },
): Promise<ApiResult> {
  const limit = readLimit(query.limit);
  const before = readBefore(query.before);
  if (limit === null || before === undefined) return reply(400, "bad_input");

  const { data, error } = await supabase.rpc("list_my_attempts", {
    p_limit: limit,
    p_before: before,
  });
  if (error) return fault(error);
  const page = parseHistory(data);
  return page === null
    ? reply(502, "server_error")
    : { status: 200, body: page };
}

// Reading is cheap but not free: 60 lists a minute per address, in memory and
// best effort like the write guards in attempts-route.ts.
export const historyLimiter = createLimiter(60, 60_000);

export function historyKey(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  return forwarded?.split(",")[0]?.trim() || "unknown";
}
