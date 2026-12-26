import { describe, expect, it } from "vitest";

import { parseSheets, todayCount, weakSpots } from "./desk";
import { buildStudyPlan } from "./study-plan";
import { practiceRunSheet, practiceSheet } from "./topic-practice";

const now = new Date(2026, 11, 24, 15).getTime();

describe("topic practice sheet", () => {
  it("counts on the desk like any sheet", () => {
    const sheet = practiceSheet("Verbal", 7, 10, now);
    expect(sheet).toEqual({
      at: now,
      score: 7,
      total: 10,
      answered: 10,
      weakest: "Verbal",
      parts: [{ category: "Verbal", right: 7, total: 10 }],
      name: "Practice: Verbal",
    });
    expect(parseSheets(JSON.stringify([sheet]))).toEqual([sheet]);
    expect(todayCount([sheet], now)).toBe(10);
    expect(weakSpots([sheet])).toEqual([
      { category: "Verbal", right: 7, total: 10 },
    ]);
  });

  it("has no weakest topic when all are right", () => {
    expect(practiceSheet("Verbal", 10, 10, now).weakest).toBeNull();
  });

  it("does not move today's topic once it is practised", () => {
    const plan = (sheets: ReturnType<typeof practiceSheet>[]) =>
      buildStudyPlan({
        categories: ["Verbal", "Quant"],
        sheets,
        examDate: null,
        now,
      }).days[0].category;
    expect(plan([])).toBe("Verbal");
    expect(plan([practiceSheet("Verbal", 2, 10, now - 1000)])).toBe("Verbal");
  });

  it("records category results and the weakest category in a mixed run", () => {
    const items = [
      { category: "Math", answer: 0 },
      { category: "English", answer: 1 },
      { category: "Logic", answer: 0 },
      { category: "Math", answer: 1 },
      { category: "English", answer: 0 },
      { category: "Logic", answer: 1 },
    ];
    const sheet = practiceRunSheet("Mixed", items, [0, 1, 1, 0, 1, 0], now);
    expect(sheet).toEqual({
      at: now,
      score: 2,
      total: 6,
      answered: 6,
      weakest: "Logic",
      parts: [
        { category: "Math", right: 1, total: 2 },
        { category: "English", right: 1, total: 2 },
        { category: "Logic", right: 0, total: 2 },
      ],
      name: "Practice: Mixed",
    });
  });
});
