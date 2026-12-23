import { describe, expect, it } from "vitest";
import { sectionSummaries, type GradedAnswer } from "./review-summary";

const marking = { marksPerCorrect: 1, marksLostPerWrong: 0.25 };

describe("sectionSummaries", () => {
  it("counts, marks and times each section", () => {
    const answers: GradedAnswer[] = [
      { section: "verbal", outcome: "right", seconds: 30 },
      { section: "logical", outcome: "blank" },
      { section: "verbal", outcome: "wrong", seconds: 50 },
      { section: "verbal", outcome: "blank", seconds: -1 },
      { section: "verbal", outcome: "right" },
    ];
    expect(sectionSummaries(answers, marking)).toEqual([
      {
        section: "verbal",
        right: 2,
        wrong: 1,
        blank: 1,
        marks: 1.75,
        share: 0.5,
        averageSeconds: 40,
      },
      {
        section: "logical",
        right: 0,
        wrong: 0,
        blank: 1,
        marks: 0,
        share: 0,
        averageSeconds: null,
      },
    ]);
  });

  it("returns nothing for no answers", () => {
    expect(sectionSummaries([], marking)).toEqual([]);
  });
});
