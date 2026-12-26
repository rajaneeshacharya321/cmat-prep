// The list of tests a student can start (queue task t45, plan in
// docs/BACKEND-TESTLIST.md). Plain functions over a Supabase client, like
// attempts-history.ts: the route file only reads the request and hands it here,
// so everything below is tested with a fake client. The database does the real
// work (list_published_tests in 20261220000700_list_published_tests.sql) and
// returns no question, option, key or explanation; the parser below also keeps
// only the listed fields, so an extra field from the server never reaches the
// browser.

import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

import type { ApiResult } from "./attempts-api";
import { createLimiter } from "./rate-limit";

export const TESTS_MAX = 200;

// The same envelope as the other attempt routes: {error: code}.
const reply = (status: number, error: string): ApiResult => ({
  status,
  body: { error },
});

const itemSchema = z.object({
  slug: z.string(),
  title: z.string(),
  durationMinutes: z.number().int().min(0),
  marksPerCorrect: z.number(),
  marksLostPerWrong: z.number(),
  questionCount: z.number().int().min(0),
  attempts: z.number().int().min(0),
  inProgress: z.boolean(),
});

const listSchema = z.object({ items: z.array(itemSchema).max(TESTS_MAX) });
export type TestListItem = z.infer<typeof itemSchema>;
export type TestList = z.infer<typeof listSchema>;

export function parseTestList(raw: unknown): TestList | null {
  const parsed = listSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

// A signed-out visitor is stopped by Postgres (permission denied, 42501): the
// function is for `authenticated` only.
function fault(error: { message?: string; code?: string }): ApiResult {
  const text = error.message ?? "";
  if (error.code === "42501" || /permission denied/i.test(text)) {
    return reply(401, "not_signed_in");
  }
  if (text.includes("not_signed_in")) return reply(401, "not_signed_in");
  return reply(502, "server_error");
}

export async function listTests(supabase: SupabaseClient): Promise<ApiResult> {
  const { data, error } = await supabase.rpc("list_published_tests");
  if (error) return fault(error);
  const list = parseTestList(data);
  return list === null
    ? reply(502, "server_error")
    : { status: 200, body: list };
}

// 600 lists a minute per address (a college lab shares one), in memory and best effort.
export const testsLimiter = createLimiter(600, 60_000);

export function testsKey(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  return forwarded?.split(",")[0]?.trim() || "unknown";
}
