import { describe, expect, it } from "vitest";
import { planDayLabel, planLine } from "./study-plan";

const now = new Date(2026, 11, 24, 15).getTime();

describe("study plan labels", () => {
  it("labels today, tomorrow and later weekdays", () => {
    expect(planDayLabel("2026-12-24", now)).toBe("Today");
    expect(planDayLabel("2026-12-25", now)).toBe("Tomorrow");
    expect(planDayLabel("2026-12-26", now)).toBe("Saturday");
  });

  it("leaves an invalid date unchanged", () => {
    expect(planDayLabel("not-a-date", now)).toBe("not-a-date");
  });

  it("explains the plan when no exam date is set", () => {
    expect(planLine(null)).toContain("Add your exam date");
  });

  it("uses singular and exam-day wording", () => {
    expect(planLine(1)).toContain("1 day to your exam");
    expect(planLine(2)).toContain("2 days to your exam");
    expect(planLine(0)).toContain("Exam day");
  });
});
