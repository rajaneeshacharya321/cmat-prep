import { describe, expect, it } from "vitest";
import { streak, type Sheet } from "./desk";

const sheet = (year: number, month: number, day: number): Sheet => ({
  at: new Date(year, month, day, 12).getTime(),
  score: 1,
  total: 1,
  weakest: null,
});

describe("desk streak across a year boundary", () => {
  it("continues from yesterday until today is practised", () => {
    const now = new Date(2027, 0, 1, 15).getTime();
    const sheets = [sheet(2026, 11, 31), sheet(2026, 11, 30)];
    expect(streak(sheets, now)).toEqual({ days: 2, today: false });
    expect(streak([sheet(2027, 0, 1), ...sheets], now)).toEqual({
      days: 3,
      today: true,
    });
    expect(streak([sheet(2026, 11, 30)], now)).toEqual({
      days: 0,
      today: false,
    });
  });
});
