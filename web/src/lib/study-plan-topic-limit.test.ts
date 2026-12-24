import { describe, expect, it } from "vitest";
import { buildStudyPlan } from "./study-plan";

const now = new Date(2026, 11, 24, 12).getTime();
const base = { sheets: [], examDate: null, now, dailyMinutes: 120 };

describe("daily topic limits", () => {
  it("does not repeat a category to fill available time", () => {
    const plan = buildStudyPlan({ ...base, categories: ["A", "B"] });
    expect(plan.days[0]).toMatchObject({
      category: "A",
      extra: ["B"],
      questions: 20,
    });
    expect(plan.days[1]).toMatchObject({
      category: "A",
      extra: ["B"],
      questions: 20,
    });
  });

  it("plans only one topic when only one category exists", () => {
    const plan = buildStudyPlan({ ...base, categories: ["A"] });
    expect(plan.days[0]).toMatchObject({ category: "A", questions: 10 });
    expect(plan.days[0].extra).toBeUndefined();
  });
});
