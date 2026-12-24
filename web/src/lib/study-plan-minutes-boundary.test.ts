import { describe, expect, it } from "vitest";
import { buildStudyPlan, topicsPerDay } from "./study-plan";
import { DAILY_GOAL } from "./desk";

describe("study plan daily minutes", () => {
  it.each([
    [null, 1],
    [0, 1],
    [30, 1],
    [31, 2],
    [60, 2],
    [90, 3],
    [120, 4],
    [180, 4],
  ])("maps %s minutes to %s topics", (minutes, expected) => {
    expect(topicsPerDay(minutes)).toBe(expected);
  });

  it("caps the daily question goal at the available categories", () => {
    const plan = buildStudyPlan({
      categories: ["math", "verbal"],
      sheets: [],
      examDate: null,
      now: new Date(2026, 11, 24, 12).getTime(),
      dailyMinutes: 120,
    });
    expect(plan.days[0].questions).toBe(2 * DAILY_GOAL);
    expect(plan.days[0].extra).toHaveLength(1);
  });
});
