// The text of saved questions (SQL in 20261224001100_my_saved_questions.sql, t242).

import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

import type { ApiResult } from "./attempts-api";
import { createLimiter } from "./rate-limit";

export const SAVED_MAX_IDS = 100;

const reply = (status: number, error: string): ApiResult => ({
  status,
  body: { error },
});

const itemSchema = z.object({
  questionId: z.string(),
  stem: z.string(),
  options: z.array(z.string()),
  kind: z.enum(["choice", "numeric"]),
  unit: z.string().nullable(),
  correct: z.number().int().min(0).max(3).nullable(),
  correctNumber: z.number().finite().nullable(),
  explanation: z.unknown().optional(),
});
const listSchema = z.object({
  items: z.array(itemSchema).max(SAVED_MAX_IDS),
});
export type SavedQuestion = z.infer<typeof itemSchema>;

export function parseSavedQuestions(raw: unknown): SavedQuestion[] | null {
  const parsed = listSchema.safeParse(raw);
  return parsed.success ? parsed.data.items : null;
}

export async function listSavedQuestions(
  supabase: SupabaseClient,
  ids: string[],
): Promise<ApiResult> {
  if (
    ids.length < 1 ||
    ids.length > SAVED_MAX_IDS ||
    ids.some((id) => id.length < 1 || id.length > 80)
  ) {
    return reply(400, "bad_input");
  }
  const { data, error } = await supabase.rpc("list_my_saved_questions", {
    p_ids: ids,
  });
  if (error) {
    const text = error.message ?? "";
    if (
      error.code === "42501" ||
      /permission denied|not_signed_in/i.test(text)
    ) {
      return reply(401, "not_signed_in");
    }
    if (text.includes("bad_input")) return reply(400, "bad_input");
    return reply(502, "server_error");
  }
  const items = parseSavedQuestions(data);
  return items === null
    ? reply(502, "server_error")
    : { status: 200, body: { items } };
}

// 60 reads a minute per address, in memory and best effort, like history.
export const savedLimiter = createLimiter(60, 60_000);

export function savedKey(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  return forwarded?.split(",")[0]?.trim() || "unknown";
}
