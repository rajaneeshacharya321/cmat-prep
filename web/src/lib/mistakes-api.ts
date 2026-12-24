// The student's missed questions (SQL in 20261224000600_my_mistakes.sql, docs/T-226.md).
// Plain functions over a Supabase client, like activity-api.ts.

import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

import type { ApiResult } from "./attempts-api";
import { createLimiter } from "./rate-limit";

export const MISTAKES_DEFAULT_LIMIT = 20;
export const MISTAKES_MAX_LIMIT = 50;
export const MISTAKES_MAX_OFFSET = 5000;

const reply = (status: number, error: string): ApiResult => ({
  status,
  body: { error },
});

const choice = z.number().int().min(0).max(3).nullable();
const numeric = z.number().finite().nullable();

const itemSchema = z.object({
  questionId: z.string(),
  section: z.string(),
  stem: z.string(),
  options: z.array(z.string()),
  kind: z.enum(["choice", "numeric"]),
  unit: z.string().nullable(),
  chosen: choice,
  number: numeric,
  correct: choice,
  correctNumber: numeric,
  explanation: z.unknown().optional(),
  outcome: z.enum(["wrong", "blank"]),
  missedAt: z.string(),
});

const pageSchema = z.object({
  items: z.array(itemSchema).max(MISTAKES_MAX_LIMIT),
  total: z.number().int().min(0),
});
export type Mistake = z.infer<typeof itemSchema>;
export type MistakesPage = z.infer<typeof pageSchema>;

export function parseMistakes(raw: unknown): MistakesPage | null {
  const parsed = pageSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

// A whole number in range, the default when absent, null for anything else.
function readWhole(
  raw: string | null,
  fallback: number,
  min: number,
  max: number,
): number | null {
  if (raw === null) return fallback;
  if (!/^(0|[1-9][0-9]{0,3})$/.test(raw)) return null;
  const value = Number(raw);
  return value >= min && value <= max ? value : null;
}

function fault(error: { message?: string; code?: string }): ApiResult {
  const text = error.message ?? "";
  if (error.code === "42501" || /permission denied/i.test(text)) {
    return reply(401, "not_signed_in");
  }
  if (text.includes("not_signed_in")) return reply(401, "not_signed_in");
  if (text.includes("bad_input")) return reply(400, "bad_input");
  return reply(502, "server_error");
}

export async function listMistakes(
  supabase: SupabaseClient,
  query: { limit: string | null; offset: string | null },
): Promise<ApiResult> {
  const limit = readWhole(
    query.limit,
    MISTAKES_DEFAULT_LIMIT,
    1,
    MISTAKES_MAX_LIMIT,
  );
  const offset = readWhole(query.offset, 0, 0, MISTAKES_MAX_OFFSET);
  if (limit === null || offset === null) return reply(400, "bad_input");

  const { data, error } = await supabase.rpc("list_my_mistakes", {
    p_limit: limit,
    p_offset: offset,
  });
  if (error) return fault(error);
  const page = parseMistakes(data);
  return page === null
    ? reply(502, "server_error")
    : { status: 200, body: page };
}

// 60 reads a minute per address, in memory and best effort, like history.
export const mistakesLimiter = createLimiter(60, 60_000);

export function mistakesKey(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  return forwarded?.split(",")[0]?.trim() || "unknown";
}
