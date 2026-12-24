import { describe, expect, it } from "vitest";

import { buildStudyPlan, topicsPerDay } from "./study-plan";

const now = new Date(2026, 11, 24, 15).getTime();
const plan = (dailyMinutes: number | null) =>
  buildStudyPlan({
    categories: ["A", "B", "C", "D"],
    sheets: [],
    examDate: null,
    now,
    dailyMinutes,
  }).days;

describe("plan by daily minutes", () => {
  it("adds a topic for each further half hour, up to four", () => {
    expect([null, 15, 30, 45, 60, 90, 120, 600].map(topicsPerDay)).toEqual([
      1, 1, 1, 2, 2, 3, 4, 4,
    ]);
  });

  it("is one topic of ten when nothing was said", () => {
    expect(plan(null)[0]).toEqual({
      date: "2026-12-24",
      category: "A",
      questions: 10,
    });
  });

  it("walks through the topics without repeating one inside a day", () => {
    const days = plan(90);
    expect(days[0]).toMatchObject({
      category: "A",
      extra: ["B", "C"],
      questions: 30,
    });
    expect(days[1]).toMatchObject({ category: "D", extra: ["A", "B"] });
  });
});
