import { describe, expect, it } from "vitest";
import {
  categoryResults,
  dayLabel,
  parseSheets,
  type Sheet,
  spotFill,
  streak,
  streakLine,
  todayCount,
  todayLine,
  weakestCategory,
  weakSpots,
  weekDays,
  welcomeLine,
} from "./desk";

// A December 2026 day in local time, so the tests do not depend on the zone.
const dec = (day: number, hour = 12) => new Date(2026, 11, day, hour).getTime();
// Sunday 13 December 2026, the last day of its Monday-first week.
const NOW = dec(13, 15);

const sheet = (at: number, extra: Partial<Sheet> = {}): Sheet => ({
  at,
  score: 4,
  total: 8,
  weakest: null,
  ...extra,
});

describe("desk", () => {
  const items = [
    { category: "Verbal", answer: 0 },
    { category: "Quant", answer: 1 },
    { category: "Quant", answer: 2 },
  ];
  it("names the category missed most, or none", () => {
    expect(weakestCategory(items, [3, null, 0])).toBe("Quant");
    expect(weakestCategory(items, [0, 1, 2])).toBeNull();
  });
  it("reads a broken store as empty", () => {
    expect(parseSheets("{oops")).toEqual([]);
    expect(parseSheets(null)).toEqual([]);
  });
  it("keeps the sheets it can read and leaves out the rest", () => {
    const raw = JSON.stringify([
      {
        at: 1,
        score: 3,
        total: 8,
        weakest: "Logic",
        answered: 7,
        parts: [{ category: "Logic", right: 1, total: 2 }],
      },
      { at: "yesterday", score: 3, total: 8 },
      "nonsense",
      null,
      {
        at: 2,
        score: 5,
        total: 8,
        weakest: 7,
        answered: "all",
        parts: [{ category: "Logic" }],
      },
    ]);
    expect(parseSheets(raw)).toEqual([
      {
        at: 1,
        score: 3,
        total: 8,
        weakest: "Logic",
        answered: 7,
        parts: [{ category: "Logic", right: 1, total: 2 }],
      },
      { at: 2, score: 5, total: 8, weakest: null },
    ]);
  });
  it("tells how each category went", () => {
    expect(categoryResults(items, [0, null, 2])).toEqual([
      { category: "Verbal", right: 1, total: 1 },
      { category: "Quant", right: 1, total: 2 },
    ]);
  });
});

describe("the day's goal", () => {
  it("counts the questions answered today", () => {
    const sheets = [
      sheet(dec(13, 9), { answered: 6 }),
      sheet(dec(13, 14)),
      sheet(dec(12), { answered: 8 }),
    ];
    expect(todayCount(sheets, NOW)).toBe(14);
    expect(todayCount([], NOW)).toBe(0);
  });
  it("says how many bubbles are left", () => {
    expect(todayLine(0)).toBe(
      "0 of 10 questions. Submit a sheet to fill the first bubbles.",
    );
    expect(todayLine(6)).toBe("6 of 10 questions. 4 bubbles to go.");
    expect(todayLine(9)).toBe("9 of 10 questions. 1 bubble to go.");
    expect(todayLine(10)).toBe("10 questions today. Goal done.");
    expect(todayLine(14)).toBe("14 questions today. Goal done.");
  });
});

describe("the week and the streak", () => {
  it("fills the days of this week that have a sheet, Monday first", () => {
    const days = weekDays([sheet(dec(11)), sheet(dec(12)), sheet(dec(3))], NOW);
    expect(days.map((day) => day.letter).join("")).toBe("MTWTFSS");
    expect(days.map((day) => day.practised)).toEqual([
      false,
      false,
      false,
      false,
      true,
      true,
      false,
    ]);
    expect(days.map((day) => day.today)).toEqual([
      false,
      false,
      false,
      false,
      false,
      false,
      true,
    ]);
  });
  it("counts the days in a row, and a day not yet practised does not break it", () => {
    expect(streak([], NOW)).toEqual({ days: 0, today: false });
    expect(streak([sheet(dec(12)), sheet(dec(11))], NOW)).toEqual({
      days: 2,
      today: false,
    });
    const run = [
      sheet(dec(13, 9)),
      sheet(dec(12)),
      sheet(dec(11)),
      sheet(dec(9)),
    ];
    expect(streak(run, NOW)).toEqual({ days: 3, today: true });
    expect(streak([sheet(dec(10))], NOW)).toEqual({ days: 0, today: false });
  });
  it("words the streak", () => {
    expect(streakLine({ days: 0, today: false })).toBe(
      "No streak yet. One sheet today starts it.",
    );
    expect(streakLine({ days: 1, today: true })).toBe(
      "First day done. Come back tomorrow.",
    );
    expect(streakLine({ days: 4, today: true })).toBe("4 days in a row.");
    expect(streakLine({ days: 3, today: false })).toBe(
      "3 days in a row. Today makes 4.",
    );
    expect(streakLine({ days: 1, today: false })).toBe(
      "1 day in a row. Today makes 2.",
    );
  });
  it("labels the day of a sheet", () => {
    expect(dayLabel(dec(13, 9), NOW)).toBe("Today");
    expect(dayLabel(dec(12, 23), NOW)).toBe("Yesterday");
    expect(dayLabel(dec(10), NOW)).toBe("3 days ago");
    expect(dayLabel(dec(1), NOW)).toBe(new Date(dec(1)).toLocaleDateString());
  });
});

describe("weak spots", () => {
  const parts = (verbal: number, quant: number) => [
    { category: "Verbal", right: verbal, total: 2 },
    { category: "Quant", right: quant, total: 2 },
  ];
  const list = [
    sheet(dec(13), { parts: parts(2, 0) }),
    sheet(dec(12)),
    sheet(dec(11), { parts: parts(1, 1) }),
  ];
  it("lists the categories weakest first, from the sheets that have results", () => {
    expect(weakSpots(list)).toEqual([
      { category: "Quant", right: 1, total: 4 },
      { category: "Verbal", right: 3, total: 4 },
    ]);
  });
  it("only looks at the latest sheets", () => {
    expect(weakSpots(list, 1)).toEqual([
      { category: "Quant", right: 0, total: 2 },
      { category: "Verbal", right: 2, total: 2 },
    ]);
    expect(weakSpots([sheet(dec(13))])).toEqual([]);
  });
  it("fills the bubbles of a row", () => {
    expect(spotFill({ category: "x", right: 3, total: 4 })).toBe(4);
    expect(spotFill({ category: "x", right: 1, total: 8 })).toBe(1);
    expect(spotFill({ category: "x", right: 0, total: 3 })).toBe(0);
    expect(spotFill({ category: "x", right: 3, total: 3 })).toBe(5);
  });
});

describe("the home page's way back", () => {
  it("keeps the name of a sheet", () => {
    const raw = JSON.stringify([
      { at: 1, score: 3, total: 4, name: "Practice sheet, Set B" },
    ]);
    expect(parseSheets(raw)[0].name).toBe("Practice sheet, Set B");
  });
  it("says what is waiting, the unfinished test first", () => {
    expect(welcomeLine(2, { answered: 3, total: 8 }, 40)).toBe(
      "Your sample test is waiting: 3 of 8 answered.",
    );
    expect(welcomeLine(1, null, 40)).toBe("1 sheet is on your desk.");
    expect(welcomeLine(4, null, null)).toBe("4 sheets are on your desk.");
    expect(welcomeLine(0, null, 1)).toBe("1 day to your exam date.");
    expect(welcomeLine(0, null, -2)).toBe("Your desk is waiting.");
    expect(welcomeLine(0, null, null)).toBeNull();
  });
});
