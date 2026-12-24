import { describe, expect, it } from "vitest";

import type { Sheet } from "./desk";
import { categoryTrends, trendWords, weekShares } from "./progress-trend";

function sheet(
  at: number,
  right: number,
  total = 10,
  category = "math",
): Sheet {
  return {
    at,
    score: right,
    total,
    weakest: null,
    parts: [{ category, right, total }],
  };
}

describe("categoryTrends", () => {
  it("is empty without sheets", () => {
    expect(categoryTrends([])).toEqual([]);
  });

  it("says thin when there is nothing earlier to compare with", () => {
    expect(categoryTrends([sheet(3, 5), sheet(2, 5), sheet(1, 5)])).toEqual([
      { category: "math", direction: "thin" },
    ]);
  });

  it("compares the latest three sheets with the three before", () => {
    const sheets = [6, 5, 4].map((at) => sheet(at, 8));
    sheets.push(...[3, 2, 1].map((at) => sheet(at, 5)));
    expect(categoryTrends(sheets)).toEqual([
      { category: "math", direction: "up", change: 30 },
    ]);
  });

  it("orders by time, not by the order given", () => {
    const sheets = [1, 2, 3].map((at) => sheet(at, 8));
    sheets.push(...[4, 5, 6].map((at) => sheet(at, 5)));
    expect(categoryTrends(sheets)[0]).toMatchObject({ direction: "down" });
  });

  it("calls a small change flat", () => {
    const sheets = [sheet(4, 11, 20), sheet(3, 0, 0), sheet(2, 0, 0)];
    sheets.push(sheet(1, 10, 20));
    expect(categoryTrends(sheets)).toEqual([
      { category: "math", direction: "flat", change: 5 },
    ]);
  });
});

describe("weekShares", () => {
  // Tuesday, 22 December 2026, local time.
  const now = new Date(2026, 11, 22, 9).getTime();

  it("returns the weeks oldest first, starting on Mondays", () => {
    const weeks = weekShares([], now, 2);
    expect(weeks.map((week) => week.start)).toEqual([
      new Date(2026, 11, 14).getTime(),
      new Date(2026, 11, 21).getTime(),
    ]);
  });

  it("shows a share only with enough questions", () => {
    const lastWeek = new Date(2026, 11, 20, 23).getTime();
    const weeks = weekShares([sheet(now, 7), sheet(lastWeek, 4, 5)], now, 2);
    expect(weeks.map((week) => week.percent)).toEqual([null, 70]);
  });

  it("leaves out a broken sheet", () => {
    expect(weekShares([sheet(now, 12)], now, 1)[0]?.total).toBe(0);
  });
});

describe("trendWords", () => {
  it("says nothing without enough data", () => {
    expect(trendWords(undefined)).toBeNull();
    expect(trendWords({ category: "Logic", direction: "thin" })).toBeNull();
  });

  it("puts the direction in words", () => {
    const at = { category: "Logic" };
    expect(trendWords({ ...at, direction: "up", change: 20 })).toBe(
      "up 20 points",
    );
    expect(trendWords({ ...at, direction: "down", change: -15 })).toBe(
      "down 15 points",
    );
    expect(trendWords({ ...at, direction: "flat", change: 3 })).toBe(
      "about the same as before",
    );
  });
});
