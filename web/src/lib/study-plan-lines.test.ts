import { describe, expect, it } from "vitest";

import type { Sheet } from "./desk";
import { orderByNeed, PLAN_SHEETS, planDayLabel, planLine } from "./study-plan";

const now = new Date(2026, 11, 29, 15).getTime();
const sheet = (a: number, b: number): Sheet => ({
  at: 0,
  score: a + b,
  total: 20,
  weakest: null,
  parts: [
    { category: "A", right: a, total: 10 },
    { category: "B", right: b, total: 10 },
  ],
});

describe("study plan lines", () => {
  it("names the days, across the new year", () => {
    expect(planDayLabel("2026-12-29", now)).toBe("Today");
    expect(planDayLabel("2026-12-30", now)).toBe("Tomorrow");
    expect(planDayLabel("2027-01-01", now)).toBe("Friday");
  });

  it("counts down to the exam", () => {
    expect(planLine(null)).toContain("Add your exam date");
    expect(planLine(0)).toBe("Exam day. Nothing planned: good luck.");
    expect(planLine(1)).toContain("1 day to your exam");
    expect(planLine(12)).toContain("12 days to your exam");
  });

  it("follows the latest sheets only, newest first", () => {
    const recent = Array.from({ length: PLAN_SHEETS }, () => sheet(9, 5));
    const old = Array.from({ length: 20 }, () => sheet(0, 10));
    expect(orderByNeed(["A", "B"], [...recent, ...old])).toEqual(["B", "A"]);
  });
});
