/**
 * exam_settings: the one record that every exam number and sentence on the
 * site is built from (D-003). No page types "100 questions" or "90 minutes"
 * by hand; pages call describeMockFormat() instead.
 *
 * What we know about the exam, and how sure we are, is in
 * docs/EXAM-FACTS.md. The ids in `sources` are the ids used in that file.
 *
 * Today this is a constant. It becomes the table of the same name when the
 * data model is built (T-030, T-036).
 */

/** "verified": read in an official TU notice. "reported": only other sites say so. */
export type FactStatus = "verified" | "reported";

export type ExamSection = {
  id: string;
  name: string;
  questions: number;
};

export type MockFormat = {
  status: FactStatus;
  /** Shown next to the format whenever it is not verified (D-020). */
  label: string | null;
  /** The day these values were last compared with their sources (YYYY-MM-DD). */
  checkedOn: string;
  /** Ids of the rows in docs/EXAM-FACTS.md that back these values. */
  sources: readonly string[];
  durationMinutes: number;
  sections: readonly ExamSection[];
  marksPerCorrect: number;
  /** 0 means there is no negative marking. */
  marksLostPerWrong: number;
};

/**
 * The mock format approved in D-020 while TU does not publish one:
 * 100 questions, 90 minutes, four sections of 25, no negative marking.
 */
export const mockFormat: MockFormat = {
  status: "reported",
  label: "Reported, not confirmed by TU",
  checkedOn: "2026-12-12",
  sources: ["S1", "S2", "S3", "S4"],
  durationMinutes: 90,
  sections: [
    { id: "verbal", name: "Verbal Ability", questions: 25 },
    { id: "quantitative", name: "Quantitative Ability", questions: 25 },
    { id: "logical", name: "Logical Reasoning", questions: 25 },
    { id: "general-awareness", name: "General Awareness", questions: 25 },
  ],
  marksPerCorrect: 1,
  marksLostPerWrong: 0,
};

export function totalQuestions(format: MockFormat): number {
  return format.sections.reduce((sum, section) => sum + section.questions, 0);
}

export function totalMarks(format: MockFormat): number {
  return totalQuestions(format) * format.marksPerCorrect;
}

function marksText(count: number): string {
  return count === 1 ? "1 mark" : `${count} marks`;
}

export type MockFormatText = {
  headline: string;
  sections: string[];
  marking: string;
  /** The label to show next to the format, or null when it is verified. */
  notice: string | null;
};

export function describeMockFormat(format: MockFormat): MockFormatText {
  return {
    headline: `${totalQuestions(format)} questions in ${format.durationMinutes} minutes`,
    sections: format.sections.map(
      (section) => `${section.name}: ${section.questions} questions`,
    ),
    marking:
      format.marksLostPerWrong === 0
        ? "No negative marking"
        : `Each wrong answer loses ${marksText(format.marksLostPerWrong)}`,
    notice: format.status === "verified" ? null : format.label,
  };
}

/** Returns what is wrong with a record, or an empty list when it is sound. */
export function validateMockFormat(format: MockFormat): string[] {
  const problems: string[] = [];

  if (format.sections.length === 0) {
    problems.push("a format needs at least one section");
  }
  const ids = new Set(format.sections.map((section) => section.id));
  if (ids.size !== format.sections.length) {
    problems.push("section ids must be unique");
  }
  for (const section of format.sections) {
    if (!Number.isInteger(section.questions) || section.questions <= 0) {
      problems.push(
        `section ${section.id}: questions must be a whole number above 0`,
      );
    }
  }
  if (
    !Number.isInteger(format.durationMinutes) ||
    format.durationMinutes <= 0
  ) {
    problems.push("duration must be a whole number of minutes above 0");
  }
  if (format.marksPerCorrect <= 0) {
    problems.push("marksPerCorrect must be above 0");
  }
  if (format.marksLostPerWrong < 0) {
    problems.push("marksLostPerWrong cannot be negative");
  }
  if (format.status !== "verified" && !format.label?.trim()) {
    problems.push("a format that is not verified needs its label (D-020)");
  }
  if (format.sources.length === 0) {
    problems.push("sources must name at least one row of docs/EXAM-FACTS.md");
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(format.checkedOn)) {
    problems.push("checkedOn must be a date written YYYY-MM-DD");
  }

  return problems;
}
