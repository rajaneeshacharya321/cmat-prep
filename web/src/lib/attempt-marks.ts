// T-070 (part): marks each question of a finished server attempt as right, wrong
// or blank, for the review screen. The server's score stays the authority.

import type { AttemptQuestion, AttemptView } from "./attempt-run";

export type Mark = "right" | "wrong" | "blank";

export type MarkedQuestion = {
  position: number;
  section: string;
  outcome: Mark;
  flagged: boolean;
};

// The server compares exact decimals; this allows for binary rounding, so that
// 7.21 against 7.2 with tolerance 0.01 is right here too.
function within(given: number, key: number, tolerance: number): boolean {
  const slack =
    Number.EPSILON * 4 * Math.max(1, Math.abs(given), Math.abs(key));
  return Math.abs(given - key) <= tolerance + slack;
}

// Null when the key is not there.
export function markOf(q: AttemptQuestion): Mark | null {
  if (q.kind === "numeric") {
    if (q.correctNumber == null) return null;
    if (q.number == null) return "blank";
    return within(q.number, q.correctNumber, q.tolerance ?? 0)
      ? "right"
      : "wrong";
  }
  if (q.correct == null) return null;
  if (q.chosen == null) return "blank";
  return q.chosen === q.correct ? "right" : "wrong";
}

// In paper order. Null for an open attempt or when any key is missing, so a
// screen never shows a half-marked review.
export function markedQuestions(view: AttemptView): MarkedQuestion[] | null {
  if (view.status === "in_progress") return null;
  const out: MarkedQuestion[] = [];
  for (const q of view.questions) {
    const outcome = markOf(q);
    if (outcome === null) return null;
    const { position, section, flagged } = q;
    out.push({ position, section, outcome, flagged });
  }
  return out.sort((a, b) => a.position - b.position);
}
