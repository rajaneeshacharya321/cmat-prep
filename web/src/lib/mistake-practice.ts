// Answering a missed question again on /mistakes (T-050 mistakes mode). Nothing
// is saved: this only says whether the new answer matches.
import { parseTyped } from "./exam-screen";
import type { Mistake } from "./mistakes-api";

export type Verdict = "right" | "wrong" | "differs" | "empty" | "unknown";

export function judge(
  item: Pick<Mistake, "kind" | "correct" | "correctNumber">,
  picked: number | null,
  typed: string,
): Verdict {
  if (item.kind === "numeric") {
    const value = parseTyped(typed);
    if (value === null || value === undefined) return "empty";
    if (item.correctNumber === null) return "unknown";
    // The list carries no margin, so another number is not called wrong.
    return value === item.correctNumber ? "right" : "differs";
  }
  if (picked === null) return "empty";
  if (item.correct === null) return "unknown";
  return picked === item.correct ? "right" : "wrong";
}

export const VERDICT_TEXT: Record<Verdict, string> = {
  right: "Correct.",
  wrong: "Not correct. Try again, or show the answer.",
  differs: "Not the exact answer. Show the answer to see any margin.",
  empty: "Choose or type an answer first.",
  unknown: "This question has no answer to check against.",
};
