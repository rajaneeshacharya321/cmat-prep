// Which questions took much longer than the test allows for each (T-072). Pure.
// "Slow" is more than one and a half times the test's time divided by its
// questions: a starting rule for the owner to change, not exam advice.

export const SLOW_FACTOR = 1.5;

type Timed = {
  startedAt: string;
  endsAt: string;
  questions: readonly { secondsSpent?: number | null }[];
};

export type SlowAnswers = {
  /** Seconds the test allows for each question. */
  each: number;
  /** Question numbers as the screen shows them, from 1. */
  numbers: number[];
};

export function slowAnswers(view: Timed): SlowAnswers | null {
  const length = (Date.parse(view.endsAt) - Date.parse(view.startedAt)) / 1000;
  if (!(length > 0) || view.questions.length === 0) return null;
  const each = length / view.questions.length;
  const numbers = view.questions.flatMap((question, index) =>
    (question.secondsSpent ?? 0) > each * SLOW_FACTOR ? [index + 1] : [],
  );
  return { each: Math.round(each), numbers };
}
