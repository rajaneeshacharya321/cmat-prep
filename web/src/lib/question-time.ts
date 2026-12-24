// Time spent on a question (t264). Kept apart from attempt-run.ts, which brings
// the validation library, so the test screen's first load stays light (T-171).

export const MAX_QUESTION_SECONDS = 21_600;

// Add visible time spent on one question. The cap is generous (six hours) and
// applies to analytics only; it never changes the server's exam deadline.
export function addQuestionSeconds(
  already: number,
  startedAt: number,
  now: number,
): number {
  if (
    !Number.isFinite(already) ||
    !Number.isFinite(startedAt) ||
    !Number.isFinite(now)
  ) {
    return Math.min(
      MAX_QUESTION_SECONDS,
      Math.max(0, Math.floor(already || 0)),
    );
  }
  const elapsed = Math.floor(Math.max(0, now - startedAt) / 1000);
  return Math.min(
    MAX_QUESTION_SECONDS,
    Math.max(0, Math.floor(already)) + elapsed,
  );
}
