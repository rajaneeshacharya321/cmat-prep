import { describe, expect, it } from "vitest";
import { buildStudyPlan } from "./study-plan";
import { practiceSheet } from "./topic-practice";

describe("daily practice stability", () => {
  const now = new Date(2026, 11, 24, 12).getTime();
  const base = { categories: ["math", "verbal"], examDate: null, now };

  it("keeps today's topic after completing its practice", () => {
    const before = buildStudyPlan({ ...base, sheets: [] });
    const after = buildStudyPlan({
      ...base,
      sheets: [practiceSheet("math", 4, 4, now)],
    });
    expect(after.days[0].category).toBe(before.days[0].category);
  });

  it("uses yesterday's practice when ordering today's topics", () => {
    const plan = buildStudyPlan({
      ...base,
      sheets: [
        practiceSheet("math", 4, 4, new Date(2026, 11, 23, 12).getTime()),
      ],
    });
    expect(plan.days[0].category).toBe("verbal");
  });
});
