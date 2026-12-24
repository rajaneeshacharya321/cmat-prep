import { describe, expect, it } from "vitest";

import { parseSheets, todayCount, weakSpots } from "./desk";
import { buildStudyPlan } from "./study-plan";
import { practiceSheet } from "./topic-practice";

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
});
