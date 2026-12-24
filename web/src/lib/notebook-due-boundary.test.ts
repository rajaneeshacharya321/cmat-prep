import { describe, expect, it } from "vitest";
import { dueMistakes, recordAnswers, REVIEW_DAYS } from "./mistake-notebook";

const DAY = 86_400_000;
const wrong = { id: "q1", category: "verbal", correct: false };
const right = { ...wrong, correct: true };

describe("review due boundary", () => {
  it("does not advance or complete a review one millisecond early", () => {
    let book = recordAnswers([], [wrong], 0);
    for (let step = 0; step < REVIEW_DAYS.length; step++) {
      const due = book[0].dueAt;
      expect(dueMistakes(book, due - 1)).toEqual([]);
      expect(recordAnswers(book, [right], due - 1)).toEqual(book);
      expect(dueMistakes(book, due)).toEqual(book);
      const next = recordAnswers(book, [right], due);
      if (step < REVIEW_DAYS.length - 1) {
        expect(next[0].dueAt).toBe(due + REVIEW_DAYS[step + 1] * DAY);
      } else {
        expect(next).toEqual([]);
      }
      book = next;
    }
  });
});
