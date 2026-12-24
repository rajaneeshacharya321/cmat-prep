import { describe, expect, it } from "vitest";
import { buildStudyPlan } from "./study-plan";
import { practiceSheet } from "./topic-practice";

describe("today's study plan", () => {
  it("does not reorder today's plan after today's topic practice", () => {
    const now = new Date(2026, 11, 24, 15).getTime();
    const midnight = new Date(2026, 11, 24).getTime();
    const base = { categories: ["A", "B"], examDate: null, now };
    const before = buildStudyPlan({ ...base, sheets: [] });
    const today = practiceSheet("A", 0, 10, midnight);
    expect(buildStudyPlan({ ...base, sheets: [today] })).toEqual(before);
    const yesterday = practiceSheet("A", 0, 10, midnight - 1);
    expect(
      buildStudyPlan({ ...base, sheets: [yesterday] }).days[0].category,
    ).toBe("B");
  });
});
