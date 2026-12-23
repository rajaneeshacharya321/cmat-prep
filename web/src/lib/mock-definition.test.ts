import { describe, expect, it } from "vitest";
import { mockFormat } from "./exam-settings";
import type { MockBuild } from "./mock-build";
import { mixLines, mockDefinition, sharedShare } from "./mock-definition";
import type { QuestionRecord } from "./question-schema";

const full: MockBuild = {
  complete: true,
  sections: [
    {
      id: "verbal",
      recordIds: ["QA-0002", "QS-0001"],
      questions: 25,
      missing: 0,
    },
    { id: "logical", recordIds: ["QA-0001"], questions: 25, missing: 0 },
  ],
};
const names = { slug: "mock-1", title: "Mock 1" };

describe("mockDefinition", () => {
  it("keeps section order and takes timer and marks from the format", () => {
    expect(mockDefinition(full, mockFormat, names)).toEqual({
      ok: true,
      definition: {
        slug: "mock-1",
        title: "Mock 1",
        duration_minutes: mockFormat.durationMinutes,
        marks_per_correct: mockFormat.marksPerCorrect,
        marks_lost_per_wrong: mockFormat.marksLostPerWrong,
        published: false,
        questions: ["QA-0002", "QS-0001", "QA-0001"],
      },
    });
  });

  it("refuses a mock with a short section", () => {
    const short: MockBuild = {
      complete: false,
      sections: [{ id: "verbal", recordIds: [], questions: 0, missing: 25 }],
    };
    expect(mockDefinition(short, mockFormat, names)).toEqual({
      ok: false,
      problems: ["verbal is short by 25"],
    });
  });

  it("refuses a slug the seed would not take", () => {
    const result = mockDefinition(full, mockFormat, {
      slug: "../Mock 1",
      title: "Mock 1",
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.problems[0]).toMatch(/^slug:/);
  });
});

describe("sharedShare", () => {
  const sets = new Map([["QS-0001", ["QA-0011", "QA-0012", "QA-0013"]]]);

  it("counts a passage set by its questions", () => {
    expect(sharedShare(["QS-0001", "QA-0001"], ["QS-0001"], sets)).toBe(0.75);
    expect(sharedShare(["QS-0001", "QA-0001"], ["QA-0009"], sets)).toBe(0);
    expect(sharedShare([], ["QA-0001"], sets)).toBe(0);
  });

  it("sees set questions that another test lists one by one", () => {
    expect(sharedShare(["QS-0001"], ["QA-0012"], sets)).toBeCloseTo(1 / 3);
  });
});

describe("mixLines", () => {
  it("counts difficulty and topic by question, sets included", () => {
    // Only the fields the function reads.
    const pool = [
      { id: "QA-0001", type: "numeric", topic: "ratio", difficulty: 2 },
      {
        id: "QS-0001",
        type: "passage_set",
        topic: "reading",
        questions: [{ difficulty: 3 }, { difficulty: 1 }],
      },
    ] as unknown as QuestionRecord[];
    const build: MockBuild = {
      complete: true,
      sections: [
        {
          id: "verbal",
          recordIds: ["QS-0001", "QA-0001"],
          questions: 3,
          missing: 0,
        },
      ],
    };
    expect(mixLines(build, pool)).toEqual([
      "verbal | difficulty 1: 1, 2: 1, 3: 1 | topics ratio: 1, reading: 2",
    ]);
  });
});
