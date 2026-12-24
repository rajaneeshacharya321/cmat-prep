export type ReportTarget = {
  questionId: string;
  section: string;
  stem: string;
  options: string[];
};

export function reportTargetHref(testSlug: string, questionId: string): string {
  return `/admin/tests?test=${encodeURIComponent(testSlug)}&question=${encodeURIComponent(questionId)}`;
}

export function findReportedQuestion(
  raw: unknown,
  questionId: string,
): ReportTarget | null {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    return null;
  }
  const questions = (raw as { questions?: unknown }).questions;
  if (!Array.isArray(questions)) return null;
  const found = questions.find(
    (item) =>
      typeof item === "object" &&
      item !== null &&
      !Array.isArray(item) &&
      (item as { questionId?: unknown }).questionId === questionId,
  );
  if (typeof found !== "object" || found === null || Array.isArray(found)) {
    return null;
  }
  const question = found as {
    section?: unknown;
    stem?: unknown;
    options?: unknown;
  };
  if (typeof question.stem !== "string") return null;
  return {
    questionId,
    section: typeof question.section === "string" ? question.section : "",
    stem: question.stem,
    options: Array.isArray(question.options)
      ? question.options.filter(
          (option): option is string => typeof option === "string",
        )
      : [],
  };
}
