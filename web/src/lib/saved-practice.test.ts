import { describe, expect, it } from "vitest";

import {
  judgeSavedQuestion,
  pickSavedPractice,
  savedPracticePool,
} from "./saved-practice";
import type { SavedQuestion } from "./saved-questions-api";

const choice: SavedQuestion = {
  questionId: "choice-1",
  stem: "Which option is correct?",
  options: ["A", "B", "C", "D"],
  kind: "choice",
  unit: null,
  correct: 2,
  correctNumber: null,
};
const numeric: SavedQuestion = {
  questionId: "numeric-1",
  stem: "Calculate the value.",
  options: [],
  kind: "numeric",
  unit: "kg",
  correct: null,
  correctNumber: 12.5,
};

describe("saved question practice", () => {
  it("uses only unique bookmarked ids with validated saved text", () => {
    const bookmarks = [
      { questionId: "choice-1" },
      { questionId: "numeric-1" },
      { questionId: "missing" },
      { questionId: "choice-1" },
    ];
    const texts = {
      "choice-1": choice,
      "numeric-1": numeric,
      wrong: { ...choice, questionId: "other-id" },
    };
    expect(savedPracticePool(bookmarks, texts).map((item) => item.id)).toEqual([
      "choice-1",
      "numeric-1",
    ]);
  });

  it("selects only saved ids and supports choice and numeric questions", () => {
    const picked = pickSavedPractice(
      [{ questionId: "numeric-1" }, { questionId: "choice-1" }],
      { "choice-1": choice, "numeric-1": numeric },
      10,
    );
    expect(picked.map((item) => item.id)).toEqual(["numeric-1", "choice-1"]);
    expect(picked[0]?.answer).toBe(12.5);
    expect(picked[1]?.answer).toBe(2);
  });

  it("checks choice answers without revealing a key before selection", () => {
    expect(judgeSavedQuestion(choice, null, "")).toBe("empty");
    expect(judgeSavedQuestion(choice, 2, "")).toBe("right");
    expect(judgeSavedQuestion(choice, 1, "")).toBe("wrong");
  });

  it("checks numeric answers exactly and handles blank input", () => {
    expect(judgeSavedQuestion(numeric, null, "12.5")).toBe("right");
    expect(judgeSavedQuestion(numeric, null, "12")).toBe("differs");
    expect(judgeSavedQuestion(numeric, null, "")).toBe("empty");
  });
});
