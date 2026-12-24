// The exam settings row of the database, read on the server (T-036, T-197 box F).
// Anything missing or wrong falls back to the constant, so a page never shows a
// half-read format.
import type { SupabaseClient } from "@supabase/supabase-js";

import {
  mockFormat,
  validateMockFormat,
  type ExamSection,
  type MockFormat,
} from "./exam-settings";

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function section(value: unknown): ExamSection | null {
  if (!isRecord(value)) return null;
  const { id, name, questions } = value;
  if (typeof id !== "string" || !id || typeof name !== "string" || !name) {
    return null;
  }
  return typeof questions === "number" ? { id, name, questions } : null;
}

/** The row as a format, or null when it cannot be trusted. */
export function examSettingsFromRow(row: unknown): MockFormat | null {
  if (!isRecord(row) || !Array.isArray(row.sections)) return null;
  const sections = row.sections.map(section);
  const { status, label, sources, checked_on: checkedOn } = row;
  if (status !== "verified" && status !== "reported") return null;
  if (!Array.isArray(sources) || !sources.every((s) => typeof s === "string")) {
    return null;
  }
  if (sections.some((s) => s === null) || typeof checkedOn !== "string") {
    return null;
  }
  const format: MockFormat = {
    status,
    label: typeof label === "string" ? label : null,
    checkedOn,
    sources,
    durationMinutes: Number(row.duration_minutes),
    sections: sections as ExamSection[],
    marksPerCorrect: Number(row.marks_per_correct),
    marksLostPerWrong: Number(row.marks_lost_per_wrong),
  };
  const numbers = [format.marksPerCorrect, format.marksLostPerWrong];
  if (!numbers.every(Number.isFinite)) return null;
  return validateMockFormat(format).length === 0 ? format : null;
}

/** `supabase` is the signed-in server client, or null when accounts are off. */
export async function readExamSettings(
  supabase: Pick<SupabaseClient, "rpc"> | null,
): Promise<MockFormat> {
  if (!supabase) return mockFormat;
  try {
    const { data, error } = await supabase.rpc("get_exam_settings");
    return (error ? null : examSettingsFromRow(data)) ?? mockFormat;
  } catch {
    return mockFormat;
  }
}
