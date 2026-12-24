import { describe, expect, it } from "vitest";
import { buildStudyPlan, PLAN_DAYS } from "./study-plan";

const now = new Date(2026, 11, 24, 12).getTime();
const base = { categories: ["A"], sheets: [], now };

describe("study plan horizon", () => {
  it("keeps seven days when the exam is just beyond the horizon", () => {
    const plan = buildStudyPlan({ ...base, examDate: "2026-12-31" });
    expect(plan.daysLeft).toBe(7);
    expect(plan.days).toHaveLength(PLAN_DAYS);
    expect(plan.days.at(-1)?.date).toBe("2026-12-30");
  });

  it("excludes the exam day at the end of the horizon", () => {
    const plan = buildStudyPlan({ ...base, examDate: "2026-12-30" });
    expect(plan.daysLeft).toBe(6);
    expect(plan.days).toHaveLength(6);
    expect(plan.days.at(-1)?.date).toBe("2026-12-29");
  });
});
