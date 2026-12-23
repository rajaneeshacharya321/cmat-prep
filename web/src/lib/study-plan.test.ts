import { describe, expect, it } from "vitest";
import type { Sheet } from "./desk";
import { buildStudyPlan, orderByNeed, PLAN_DAYS } from "./study-plan";

const now = new Date(2026, 11, 29, 15, 0).getTime();
const categories = ["verbal", "maths", "logic"];
const sheet: Sheet = {
  at: now,
  score: 5,
  total: 8,
  weakest: "maths",
  parts: [
    { category: "verbal", right: 4, total: 4 },
    { category: "maths", right: 1, total: 4 },
  ],
};

describe("orderByNeed", () => {
  it("puts untried first, then the weakest", () => {
    expect(orderByNeed(categories, [sheet])).toEqual([
      "logic",
      "maths",
      "verbal",
    ]);
  });
});

describe("buildStudyPlan", () => {
  const base = { categories, sheets: [sheet], examDate: null, now };

  it("plans a week and crosses the new year", () => {
    const plan = buildStudyPlan(base);
    expect(plan.daysLeft).toBeNull();
    expect(plan.days).toHaveLength(PLAN_DAYS);
    expect(plan.days[0]).toMatchObject({
      date: "2026-12-29",
      category: "logic",
    });
    expect(plan.days[3]).toMatchObject({
      date: "2027-01-01",
      category: "logic",
    });
  });

  it("stops before the exam day", () => {
    const plan = buildStudyPlan({ ...base, examDate: "2026-12-31" });
    expect(plan.daysLeft).toBe(2);
    expect(plan.days.map((day) => day.date)).toEqual([
      "2026-12-29",
      "2026-12-30",
    ]);
  });

  it("is empty on the exam day", () => {
    const plan = buildStudyPlan({ ...base, examDate: "2026-12-29" });
    expect(plan).toEqual({ daysLeft: 0, days: [] });
  });

  it("ignores a date that has passed", () => {
    const plan = buildStudyPlan({ ...base, examDate: "2026-12-01" });
    expect(plan.daysLeft).toBeNull();
    expect(plan.days).toHaveLength(PLAN_DAYS);
  });

  it("has no days without categories", () => {
    expect(buildStudyPlan({ ...base, categories: [] }).days).toEqual([]);
  });
});
