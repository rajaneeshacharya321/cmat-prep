// Calls to Supabase that keep the exam date in step with the account (T-131).
// The decision is in profile-sync.ts.

import type { SupabaseClient } from "@supabase/supabase-js";

import {
  applyExamDate,
  dayOf,
  readExamDate,
  readExamDateAt,
} from "./exam-date";
import { resolveExamDate, type ExamDateState } from "./profile-sync";
import {
  asMinutes,
  asProgram,
  asStamp,
  parseStudyProfile,
  readStudyProfileRaw,
  saveStudyProfile,
} from "./study-profile";

// The study profile, newer change wins. Its own request: a database without the
// study_profile migration fails here and the exam date still syncs.
export async function syncStudyProfile(
  supabase: SupabaseClient,
  userId: string,
): Promise<void> {
  const { data, error } = await supabase
    .from("profiles")
    .select("program, daily_minutes, study_at")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) return;
  const local = parseStudyProfile(readStudyProfileRaw());
  const at = data ? asStamp(Number(data.study_at)) : 0;
  if (data && at > local.at) {
    saveStudyProfile({
      program: asProgram(data.program),
      dailyMinutes: asMinutes(data.daily_minutes),
      at,
    });
  } else if (local.at > at) {
    await supabase.from("profiles").upsert(
      {
        user_id: userId,
        program: local.program,
        daily_minutes: local.dailyMinutes,
        study_at: local.at,
      },
      { onConflict: "user_id" },
    );
  }
}

// A failure leaves this browser's date as it was; the next sync tries again.
export async function syncProfile(
  supabase: SupabaseClient,
  userId: string,
): Promise<void> {
  const { data, error } = await supabase
    .from("profiles")
    .select("exam_date, exam_date_at")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) return;

  let remote: ExamDateState | null = null;
  if (data) {
    const date: unknown = data.exam_date;
    remote = {
      date: typeof date === "string" && dayOf(date) !== null ? date : null,
      at: Number(data.exam_date_at) || 0,
    };
  }
  const local: ExamDateState = { date: readExamDate(), at: readExamDateAt() };
  const move = resolveExamDate(local, remote, Date.now());

  if (move.action === "pull") {
    applyExamDate(move.date, move.at);
  } else if (move.action === "push") {
    const { error: sendError } = await supabase
      .from("profiles")
      .upsert(
        { user_id: userId, exam_date: move.date, exam_date_at: move.at },
        { onConflict: "user_id" },
      );
    // Stamp an old date once the account holds it, so it is not sent again.
    // Not when the student has changed it while it was being sent.
    const unchanged =
      readExamDate() === local.date && readExamDateAt() === local.at;
    if (!sendError && local.at !== move.at && unchanged) {
      applyExamDate(move.date, move.at);
    }
  }
}
