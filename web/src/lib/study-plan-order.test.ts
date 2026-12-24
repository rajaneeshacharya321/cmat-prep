import { describe, expect, it } from "vitest";
import type { Sheet } from "./desk";
import { orderByNeed, PLAN_SHEETS } from "./study-plan";

const sheet = (category: string, right: number, total: number): Sheet => ({
  at: 1,
  score: right,
  total,
  weakest: null,
  parts: [{ category, right, total }],
});

describe("study plan category ordering", () => {
  it("ignores impossible category totals", () => {
    const sheets = [sheet("A", 3, 2), sheet("B", 1, 2), sheet("A", -1, 3)];
    expect(orderByNeed(["B", "A"], sheets)).toEqual(["A", "B"]);
  });

  it("uses only the latest five sheets with parts", () => {
    const sheets = [
      ...Array.from({ length: PLAN_SHEETS }, () => sheet("A", 1, 1)),
      sheet("B", 1, 1),
    ];
    expect(orderByNeed(["A", "B"], sheets)).toEqual(["B", "A"]);
  });
});
