import { describe, expect, it } from "vitest";

import {
  buildDeal,
  dealSheet,
  demoGroups,
  firstDeal,
  gradeSheet,
  verdictFor,
} from "./home-demo";

const allQuestions = demoGroups.flat();

describe("demo questions", () => {
  it("gives every question four different options and a valid answer", () => {
    for (const question of allQuestions) {
      expect(new Set(question.options).size).toBe(4);
      expect(question.options.every((option) => option.trim() !== "")).toBe(
        true,
      );
      expect(question.options[question.answer]).toBeDefined();
    }
  });

  it("names a category, a prompt and an explanation for every question", () => {
    for (const question of allQuestions) {
      expect(question.category.trim()).not.toBe("");
      expect(question.prompt.trim()).not.toBe("");
      expect(question.note.trim()).not.toBe("");
    }
  });

  it("keeps both questions of a group on one category", () => {
    for (const [first, second] of demoGroups) {
      expect(first.category).toBe(second.category);
      expect(first.prompt).not.toBe(second.prompt);
    }
  });
});

describe("dealing a sheet", () => {
  it("starts from the first question of every group", () => {
    expect(firstDeal.questions).toEqual(demoGroups.map((group) => group[0]));
  });

  it("takes one question from each group", () => {
    const deal = buildDeal([1, 0, 1, 0]);
    expect(deal.questions).toHaveLength(demoGroups.length);
    deal.questions.forEach((question, i) => {
      expect(demoGroups[i]).toContain(question);
    });
  });

  it("never repeats the previous pattern, even with stuck random numbers", () => {
    const stuck = () => 0.1;
    const next = dealSheet(firstDeal.pattern, stuck);
    expect(next.pattern).not.toEqual(firstDeal.pattern);
  });
});

describe("grading a sheet", () => {
  const { questions } = firstDeal;
  const allRight: number[] = questions.map((question) => question.answer);

  it("gives full marks when every answer is right", () => {
    expect(gradeSheet(questions, allRight)).toEqual({
      score: questions.length,
      total: questions.length,
      weakest: null,
    });
  });

  it("counts a blank as wrong and names the first missed topic", () => {
    const answers: (number | null)[] = [...allRight];
    answers[1] = null;
    answers[2] = (questions[2].answer + 1) % 4;
    const result = gradeSheet(questions, answers);
    expect(result.score).toBe(questions.length - 2);
    expect(result.weakest).toBe(questions[1].category);
  });
});

describe("the verdict", () => {
  it("praises a full sheet", () => {
    const result = { score: 4, total: 4, weakest: null };
    expect(verdictFor(result, "Sita")).toBe(
      "Full marks, Sita! That was only the warm-up.",
    );
  });

  it("points at the weakest topic otherwise", () => {
    const middling = { score: 2, total: 4, weakest: "Logic" };
    expect(verdictFor(middling, "")).toBe("Not bad. Look at logic next.");
    const low = { score: 1, total: 4, weakest: "General awareness" };
    expect(verdictFor(low, "  ")).toBe(
      "Rough start, but now you know where to begin: general awareness.",
    );
  });
});
