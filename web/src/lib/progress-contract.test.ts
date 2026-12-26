import { describe, expect, it } from "vitest";

import { parseProgress } from "./progress-contract";

const emptyTiming = {
  timedQuestions: 0,
  totalSeconds: 0,
  averageSeconds: null,
  sections: [],
};

describe("progress response contract", () => {
  it("keeps only the documented fields from a valid response", () => {
    expect(
      parseProgress({
        attempts: 2,
        extra: "not exposed",
        timing: {
          timedQuestions: 2,
          totalSeconds: 90,
          averageSeconds: 45,
          extra: "not exposed",
          sections: [
            {
              section: "Quantitative Ability",
              timedQuestions: 2,
              totalSeconds: 90,
              averageSeconds: 45,
              answerKey: "not exposed",
            },
          ],
        },
        sections: [
          {
            section: "Quantitative Ability",
            total: 10,
            correct: 7,
            wrong: 2,
            blank: 1,
            recentTotal: 5,
            recentCorrect: 4,
            answerKey: 3,
          },
        ],
      }),
    ).toEqual({
      attempts: 2,
      sections: [
        {
          section: "Quantitative Ability",
          total: 10,
          correct: 7,
          wrong: 2,
          blank: 1,
          recentTotal: 5,
          recentCorrect: 4,
        },
      ],
      timing: {
        timedQuestions: 2,
        totalSeconds: 90,
        averageSeconds: 45,
        sections: [
          {
            section: "Quantitative Ability",
            timedQuestions: 2,
            totalSeconds: 90,
            averageSeconds: 45,
          },
        ],
      },
    });
  });

  it.each([
    null,
    [],
    { attempts: -1, sections: [], timing: emptyTiming },
    { attempts: 1.5, sections: [], timing: emptyTiming },
    {
      attempts: 0,
      sections: [],
      timing: {
        timedQuestions: -1,
        totalSeconds: 0,
        averageSeconds: null,
        sections: [],
      },
    },
    {
      attempts: 0,
      sections: [],
      timing: {
        timedQuestions: 0,
        totalSeconds: 0,
        averageSeconds: "45",
        sections: [],
      },
    },
    {
      attempts: 0,
      sections: [],
      timing: {
        timedQuestions: 1,
        totalSeconds: 20,
        averageSeconds: 20,
        sections: [
          {
            section: "Verbal",
            timedQuestions: 1,
            totalSeconds: -1,
            averageSeconds: 20,
          },
        ],
      },
    },
    {
      attempts: 0,
      sections: [],
      timing: { ...emptyTiming, averageSeconds: 0 },
    },
    { attempts: 0, sections: {}, timing: emptyTiming },
    {
      attempts: 0,
      sections: [{ section: "Verbal", total: -1 }],
      timing: emptyTiming,
    },
    {
      attempts: 0,
      timing: emptyTiming,
      sections: Array.from({ length: 101 }, () => ({
        section: "Verbal",
        total: 0,
        correct: 0,
        wrong: 0,
        blank: 0,
        recentTotal: 0,
        recentCorrect: 0,
      })),
    },
  ])("rejects malformed response %#", (value) => {
    expect(parseProgress(value)).toBeNull();
  });
});
