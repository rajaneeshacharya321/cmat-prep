import { describe, expect, it } from "vitest";

import { questionId, samplePaper, sheetAnswers } from "./sample-test";

describe("sample sheet in the mistake notebook", () => {
  it("gives every sample question its own id", () => {
    const ids = samplePaper.map((item) => questionId(item.prompt));
    expect(new Set(ids).size).toBe(samplePaper.length);
  });

  it("marks right answers correct, wrong and blank ones not", () => {
    const paper = samplePaper.slice(0, 3);
    const marks = [paper[0].answer, (paper[1].answer + 1) % 4, null];
    expect(sheetAnswers(paper, marks).map((a) => a.correct)).toEqual([
      true,
      false,
      false,
    ]);
  });
});
