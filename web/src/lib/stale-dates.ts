// Stale-date alert (T-038): a fact last checked more than 30 days ago, or an
// event date that has passed, must be looked at again before students trust it.
import { dayOf, daysUntil } from "./exam-date";

export const MAX_AGE_DAYS = 30;

export type DatedItem = {
  id: string;
  /** The day the item was last compared with its source (YYYY-MM-DD). */
  checkedOn: string;
  /** The day the item announces (exam, deadline), if it has one. */
  eventOn?: string;
};

export type DateProblem =
  "bad-date" | "checked-in-future" | "stale" | "event-passed";

export type DateAlert = { id: string; problem: DateProblem };

export function dateProblems(item: DatedItem, now: number): DateProblem[] {
  const problems: DateProblem[] = [];
  const checked = dayOf(item.checkedOn);
  const event = item.eventOn === undefined ? undefined : dayOf(item.eventOn);

  if (checked === null || event === null) problems.push("bad-date");
  if (checked !== null) {
    const age = -daysUntil(checked, now);
    if (age < 0) problems.push("checked-in-future");
    if (age > MAX_AGE_DAYS) problems.push("stale");
  }
  // The day of the event itself has not passed yet.
  if (typeof event === "number" && daysUntil(event, now) < 0) {
    problems.push("event-passed");
  }

  return problems;
}

export function dateAlerts(
  items: readonly DatedItem[],
  now: number,
): DateAlert[] {
  return items.flatMap((item) =>
    dateProblems(item, now).map((problem) => ({ id: item.id, problem })),
  );
}
