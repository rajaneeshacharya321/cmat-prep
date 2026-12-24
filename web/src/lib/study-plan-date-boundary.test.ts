import { describe, expect, it } from "vitest";
import { buildStudyPlan } from "./study-plan";

describe("study plan calendar boundaries", () => {
  it("includes leap day when planning across February", () => {
    const now = new Date(2028, 1, 28, 12).getTime();
    const plan = buildStudyPlan({
      categories: ["math"],
      sheets: [],
      examDate: "2028-03-02",
      now,
    });
    expect(plan.daysLeft).toBe(3);
    expect(plan.days.map((day) => day.date)).toEqual([
      "2028-02-28",
      "2028-02-29",
      "2028-03-01",
    ]);
  });

  it("treats an impossible exam date as unset", () => {
    const plan = buildStudyPlan({
      categories: ["math"],
      sheets: [],
      examDate: "2027-02-29",
      now: new Date(2027, 1, 28, 12).getTime(),
    });
    expect(plan.daysLeft).toBeNull();
    expect(plan.days).toHaveLength(7);
  });
});
