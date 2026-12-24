// Right, wrong and blank per section over finished tests (SQL in
// 20261224000700_section_progress.sql). Plain functions over a Supabase client.

import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

import type { ApiResult } from "./attempts-api";
import { createLimiter } from "./rate-limit";

const count = z.number().int().min(0);

const sectionSchema = z.object({
  section: z.string(),
  total: count,
  correct: count,
  wrong: count,
  blank: count,
  recentTotal: count,
  recentCorrect: count,
});

const progressSchema = z.object({
  attempts: count,
  sections: z.array(sectionSchema).max(100),
});
export type Progress = z.infer<typeof progressSchema>;

export function parseProgress(raw: unknown): Progress | null {
  const parsed = progressSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

const reply = (status: number, error: string): ApiResult => ({
  status,
  body: { error },
});

function fault(error: { message?: string; code?: string }): ApiResult {
  const text = error.message ?? "";
  if (error.code === "42501" || /permission denied/i.test(text)) {
    return reply(401, "not_signed_in");
  }
  if (text.includes("not_signed_in")) return reply(401, "not_signed_in");
  return reply(502, "server_error");
}

export async function getProgress(
  supabase: SupabaseClient,
): Promise<ApiResult> {
  const { data, error } = await supabase.rpc("my_section_progress");
  if (error) return fault(error);
  const progress = parseProgress(data);
  return progress === null
    ? reply(502, "server_error")
    : { status: 200, body: progress };
}

// 60 reads a minute per address, in memory and best effort, like history.
export const progressLimiter = createLimiter(60, 60_000);

export function progressKey(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  return forwarded?.split(",")[0]?.trim() || "unknown";
}
