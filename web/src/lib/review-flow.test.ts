// A finished attempt goes through marking into the section summary (T-070).
import { describe, expect, it } from "vitest";
import { markedQuestions } from "./attempt-marks";
import type { AttemptView } from "./attempt-run";
import { sectionSummaries } from "./review-summary";

// Only the fields the two functions read.
const view = {
  status: "submitted",
  questions: [
    { position: 2, section: "logical", kind: "choice", correct: "A" },
    {
      position: 1,
      section: "verbal",
      kind: "choice",
      correct: "B",
      chosen: "B",
    },
    {
      position: 3,
      section: "verbal",
      kind: "choice",
      correct: "C",
      chosen: "D",
    },
  ],
} as unknown as AttemptView;

describe("review flow", () => {
  it("turns a finished attempt into section totals in paper order", () => {
    const marked = markedQuestions(view);
    expect(marked).not.toBeNull();
    const totals = sectionSummaries(marked ?? [], {
      marksPerCorrect: 1,
      marksLostPerWrong: 0,
    });
    expect(
      totals.map(({ section, right, wrong, blank, marks }) => [
        section,
        right,
        wrong,
        blank,
        marks,
      ]),
    ).toEqual([
      ["verbal", 1, 1, 0, 1],
      ["logical", 0, 0, 1, 0],
    ]);
  });
});
