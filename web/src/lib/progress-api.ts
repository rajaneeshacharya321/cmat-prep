// Account-scoped section accuracy and time summaries. Plain functions over a
// Supabase client; the browser only receives validated aggregate data.

import type { SupabaseClient } from "@supabase/supabase-js";

import type { ApiResult } from "./attempts-api";
import { createLimiter } from "./rate-limit";
import { parseProgress } from "./progress-contract";
export { parseProgress } from "./progress-contract";
export type { Progress } from "./progress-contract";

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
  const [sectionResult, timingResult] = await Promise.all([
    supabase.rpc("my_section_progress"),
    supabase.rpc("my_section_timing"),
  ]);
  if (sectionResult.error) return fault(sectionResult.error);
  if (timingResult.error) return fault(timingResult.error);
  const progress = parseProgress(
    Object.assign({}, sectionResult.data, { timing: timingResult.data }),
  );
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
