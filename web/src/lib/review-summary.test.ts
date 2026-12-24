import { describe, expect, it } from "vitest";
import {
  sectionResultRows,
  sectionSummaries,
  type GradedAnswer,
} from "./review-summary";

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

describe("sectionResultRows", () => {
  it("keeps server order and reports right, wrong, blank, total and share", () => {
    expect(
      sectionResultRows({
        Verbal: { total: 10, correct: 6, wrong: 3, blank: 1 },
        Quant: { total: 0, correct: 0, wrong: 0, blank: 0 },
      }),
    ).toEqual([
      {
        section: "Verbal",
        total: 10,
        right: 6,
        wrong: 3,
        blank: 1,
        share: 0.6,
      },
      {
        section: "Quant",
        total: 0,
        right: 0,
        wrong: 0,
        blank: 0,
        share: 0,
      },
    ]);
  });

  it("uses copied marking and tracked question times when supplied", () => {
    expect(
      sectionResultRows(
        { Verbal: { total: 2, correct: 1, wrong: 1, blank: 0 } },
        { marksPerCorrect: 1, marksLostPerWrong: 0.25 },
        [
          { section: "Verbal", secondsSpent: 40 },
          { section: "Verbal", secondsSpent: 20 },
        ],
        true,
      ),
    ).toEqual([
      {
        section: "Verbal",
        total: 2,
        right: 1,
        wrong: 1,
        blank: 0,
        share: 0.5,
        marks: 0.75,
        averageSeconds: 30,
      },
    ]);
  });
});
