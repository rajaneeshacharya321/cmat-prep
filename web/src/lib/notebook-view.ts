// What the desk says about the mistake notebook (T-072).
import { daysUntil } from "./exam-date";
import { dueMistakes, type Mistake } from "./mistake-notebook";

export type NotebookView = {
  /** To review now, the longest overdue first. */
  due: Mistake[];
  /** How many wait for a later day. */
  later: number;
  /** When the first of those is due, or null when none waits. */
  nextAt: number | null;
};

// Only questions that still exist count: a rewritten question has a new id and
// its old record can never be reviewed.
export function notebookView(
  notebook: readonly Mistake[],
  known: ReadonlySet<string>,
  now: number,
): NotebookView {
  const live = notebook.filter((entry) => known.has(entry.id));
  const waiting = live.filter((entry) => entry.dueAt > now);
  return {
    due: dueMistakes(live, now),
    later: waiting.length,
    nextAt: waiting.length
      ? Math.min(...waiting.map((entry) => entry.dueAt))
      : null,
  };
}

function when(at: number, now: number): string {
  const days = daysUntil(new Date(at).setHours(0, 0, 0, 0), now);
  if (days <= 0) return "later today";
  return days === 1 ? "tomorrow" : `in ${days} days`;
}

export function notebookLine(view: NotebookView, now: number): string {
  const due = view.due.length;
  if (due > 0) {
    return `${due} ${due === 1 ? "question" : "questions"} to review now.`;
  }
  if (view.nextAt !== null) {
    return `Nothing to review now. ${view.later} waiting, the next one ${when(view.nextAt, now)}.`;
  }
  return "Questions you miss or leave blank come back here for review.";
}
