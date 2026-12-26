import { describe, expect, it } from "vitest";

import { mockFormat, totalQuestions } from "./exam-settings";
import { mapExamSettingsRow } from "./exam-settings-row";

const row = {
  exam: "cmat",
  sections: [
    { id: "verbal", name: "Verbal Ability", questions: 25 },
    { id: "quantitative", name: "Quantitative Ability", questions: 25 },
    { id: "logical", name: "Logical Reasoning", questions: 25 },
    { id: "general-awareness", name: "General Awareness", questions: 25 },
  ],
  duration_minutes: 90,
  marks_per_correct: 1,
  marks_lost_per_wrong: 0,
  pass_mark: null,
  status: "reported",
  label: "Reported, not confirmed by TU",
  sources: ["S1", "S2", "S3", "S4"],
  checked_on: "2026-12-12",
};

describe("mapExamSettingsRow", () => {
  it("maps the database row to the validated app format", () => {
    const result = mapExamSettingsRow(row);
    expect(result).toEqual(mockFormat);
    expect(result && totalQuestions(result)).toBe(100);
    expect(result?.status).toBe("reported");
    expect(result?.label).toBe("Reported, not confirmed by TU");
  });

  it("accepts numeric values returned as numeric strings", () => {
    const result = mapExamSettingsRow({
      ...row,
      duration_minutes: "90",
      marks_per_correct: "1.0",
      marks_lost_per_wrong: "0",
    });
    expect(result?.durationMinutes).toBe(90);
    expect(result?.marksPerCorrect).toBe(1);
  });

  it("rejects another exam or an unknown fact status", () => {
    expect(mapExamSettingsRow({ ...row, exam: "other" })).toBeNull();
    expect(mapExamSettingsRow({ ...row, status: "draft" })).toBeNull();
  });

  it("rejects missing provenance, duplicate sections and malformed dates", () => {
    expect(mapExamSettingsRow({ ...row, sources: [] })).toBeNull();
    expect(
      mapExamSettingsRow({
        ...row,
        sections: [row.sections[0], row.sections[0]],
      }),
    ).toBeNull();
    expect(mapExamSettingsRow({ ...row, checked_on: "12/12/2026" })).toBeNull();
  });

  it("rejects invalid section counts and non-finite marks", () => {
    expect(
      mapExamSettingsRow({
        ...row,
        sections: [{ id: "verbal", name: "Verbal Ability", questions: 0 }],
      }),
    ).toBeNull();
    expect(mapExamSettingsRow({ ...row, marks_per_correct: "NaN" })).toBeNull();
  });
});
