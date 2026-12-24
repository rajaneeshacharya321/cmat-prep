import { describe, expect, it } from "vitest";
import { weekDays, type Sheet } from "./desk";

describe("desk week across a year boundary", () => {
  it("keeps Monday through Sunday in the same week", () => {
    const now = new Date(2027, 0, 1, 12).getTime();
    const sheet = (year: number, month: number, day: number): Sheet => ({
      at: new Date(year, month, day, 12).getTime(),
      score: 1,
      total: 1,
      weakest: null,
    });
    const days = weekDays(
      [
        sheet(2026, 11, 27),
        sheet(2026, 11, 28),
        sheet(2027, 0, 1),
        sheet(2027, 0, 3),
        sheet(2027, 0, 4),
      ],
      now,
    );
    expect(days.map((day) => day.practised)).toEqual([
      true,
      false,
      false,
      false,
      true,
      false,
      true,
    ]);
    expect(days.map((day) => day.today)).toEqual([
      false,
      false,
      false,
      false,
      true,
      false,
      false,
    ]);
  });
});
