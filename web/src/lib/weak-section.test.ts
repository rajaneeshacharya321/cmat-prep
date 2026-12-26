import { describe, expect, it } from "vitest";

import { weakestSection } from "./weak-section";

const score = (
  section: string,
  correct: number,
  total: number,
  recentCorrect = correct,
  recentTotal = total,
) => ({ section, correct, total, recentCorrect, recentTotal });

describe("weakest section", () => {
  it("picks the lowest share among sections open for practice", () => {
    const scores = [score("a", 8, 10), score("b", 3, 10), score("c", 1, 10)];
    expect(weakestSection(scores, ["a", "b"])).toEqual({
      section: "b",
      percent: 30,
    });
  });

  it("goes by recent answers when there are enough of them", () => {
    const scores = [score("a", 2, 20, 9, 10), score("b", 12, 20, 5, 10)];
    expect(weakestSection(scores, ["a", "b"])?.section).toBe("b");
  });

  it("says nothing on too few answers or a perfect record", () => {
    expect(weakestSection([score("a", 0, 4)], ["a"])).toBeNull();
    expect(weakestSection([score("a", 10, 10)], ["a"])).toBeNull();
    expect(weakestSection([], ["a"])).toBeNull();
  });
});
