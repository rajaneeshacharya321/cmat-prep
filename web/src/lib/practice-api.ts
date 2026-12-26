// Section practice (T-050): the checks on what goes to and comes from the three
// database functions. Keys arrive only in the answer to a check.
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

import type { ApiResult } from "./attempts-api";
import { createLimiter } from "./rate-limit";

const sectionsSchema = z.array(
  z.object({ section: z.string(), count: z.number().int().min(0) }),
);
const questionsSchema = z
  .array(
    z.object({
      testId: z.string().uuid(),
      position: z.number().int().min(0),
      section: z.string(),
      stem: z.string(),
      options: z.array(z.string()).nullable(),
      kind: z.enum(["choice", "numeric"]),
      unit: z.string().nullable(),
    }),
  )
  .max(20);
const resultSchema = z.object({
  right: z.boolean(),
  correct: z.number().int().nullable(),
  correctNumber: z.number().nullable(),
  explanation: z.unknown(),
});
export const answerSchema = z.object({
  testId: z.string().uuid(),
  position: z.number().int().min(0).max(100_000),
  chosen: z.number().int().min(0).max(3).nullable(),
  number: z.number().gt(-1e15).lt(1e15).nullable(),
});

export type PracticeSection = z.infer<typeof sectionsSchema>[number];
export type PracticeQuestion = z.infer<typeof questionsSchema>[number];
export type PracticeResult = z.infer<typeof resultSchema>;

const reply = (status: number, error: string): ApiResult => ({
  status,
  body: { error },
});

function fault(error: { message?: string; code?: string }): ApiResult {
  const text = error.message ?? "";
  if (error.code === "42501" || /permission denied|not_signed_in/i.test(text)) {
    return reply(401, "not_signed_in");
  }
  if (text.includes("not_found")) return reply(404, "not_found");
  if (text.includes("no_answer")) return reply(400, "no_answer");
  return reply(502, "server_error");
}

export async function listSections(
  supabase: SupabaseClient,
): Promise<ApiResult> {
  const { data, error } = await supabase.rpc("list_practice_sections");
  if (error) return fault(error);
  const parsed = sectionsSchema.safeParse(data);
  return parsed.success
    ? { status: 200, body: { sections: parsed.data } }
    : reply(502, "server_error");
}

export async function getQuestions(
  supabase: SupabaseClient,
  section: string | null,
  count: number,
): Promise<ApiResult> {
  const { data, error } = await supabase.rpc("get_practice_questions", {
    p_section: section,
    p_count: count,
  });
  if (error) return fault(error);
  const parsed = questionsSchema.safeParse(data);
  return parsed.success
    ? { status: 200, body: { questions: parsed.data } }
    : reply(502, "server_error");
}

export async function checkAnswer(
  supabase: SupabaseClient,
  raw: unknown,
): Promise<ApiResult> {
  const input = answerSchema.safeParse(raw);
  if (!input.success) return reply(400, "bad_request");
  const { data, error } = await supabase.rpc("check_practice_answer", {
    p_test_id: input.data.testId,
    p_position: input.data.position,
    p_chosen: input.data.chosen,
    p_number: input.data.number,
  });
  if (error) return fault(error);
  const parsed = resultSchema.safeParse(data);
  return parsed.success
    ? { status: 200, body: parsed.data }
    : reply(502, "server_error");
}

// Per address, in memory and best effort (a college lab shares one).
export const practiceLimiter = createLimiter(1200, 60_000);
