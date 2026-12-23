import { describe, expect, it } from "vitest";

import type { Sheet } from "./desk";
import { readiness } from "./readiness";

const sheet = (score: number, total = 20): Sheet => ({
  at: 0,
  score,
  total,
  weakest: null,
});
const many = (count: number, score: number, total = 20) =>
  Array.from({ length: count }, () => sheet(score, total));

describe("readiness", () => {
  it("says what is missing and gives no number", () => {
    expect(readiness([])).toEqual({
      ready: false,
      needSheets: 3,
      needQuestions: 50,
    });
    expect(readiness(many(2, 30, 40))).toEqual({
      ready: false,
      needSheets: 1,
      needQuestions: 0,
    });
    expect(readiness(many(5, 8, 8))).toEqual({
      ready: false,
      needSheets: 0,
      needQuestions: 10,
    });
  });

  it("gives a range around the share answered right", () => {
    expect(readiness(many(3, 12))).toEqual({
      ready: true,
      low: 49,
      high: 70,
      sheets: 3,
      questions: 60,
    });
  });

  it("stays inside 0 to 100", () => {
    expect(readiness(many(3, 20))).toMatchObject({ low: 95, high: 100 });
    expect(readiness(many(3, 0))).toMatchObject({ low: 0, high: 5 });
  });

  it("uses only the latest ten sheets", () => {
    const list = [...many(10, 20), ...many(10, 0)];
    expect(readiness(list)).toMatchObject({ high: 100, questions: 200 });
  });

  it("leaves out sheets that make no sense", () => {
    const bad = [sheet(21), sheet(-1), sheet(0, 0), sheet(1.5)];
    expect(readiness([...bad, ...many(3, 12)])).toMatchObject({
      sheets: 3,
      questions: 60,
    });
  });
});
