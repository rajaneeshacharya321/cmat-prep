import { describe, expect, it } from "vitest";
import type { Sheet } from "./desk";
import {
  differs,
  fitsServerLimits,
  mergeSheets,
  missingFrom,
  rowToSheet,
  rowsToSheets,
  sheetToRow,
} from "./sheet-sync";

const full: Sheet = {
  at: 2000,
  score: 7,
  total: 10,
  weakest: "Verbal",
  answered: 9,
  parts: [{ category: "Verbal", right: 3, total: 5 }],
  name: "Mock 1",
};
const bare: Sheet = { at: 1000, score: 4, total: 10, weakest: null };

describe("sheet rows", () => {
  it("carries a sheet to a row and back", () => {
    expect(rowToSheet(sheetToRow(full, "u1"))).toEqual(full);
    expect(rowToSheet(sheetToRow(bare, "u1"))).toEqual(bare);
  });
  it("leaves out what an older sheet never had", () => {
    const row = sheetToRow(bare, "u1");
    expect(row.answered).toBeNull();
    expect(row.parts).toBeNull();
    expect(row.name).toBeNull();
    expect(row.user_id).toBe("u1");
  });
  it("reads a moment that arrives as text", () => {
    const row = { ...sheetToRow(bare, "u1"), at_ms: "1000" };
    expect(rowToSheet(row)?.at).toBe(1000);
  });
  it("drops rows that are not sheets", () => {
    expect(rowToSheet(null)).toBeNull();
    expect(rowToSheet({ at_ms: "soon", score: 1, total: 2 })).toBeNull();
    expect(rowsToSheets([sheetToRow(bare, "u1"), 5, {}])).toEqual([bare]);
  });
});

describe("merging", () => {
  it("puts both lists together, newest first", () => {
    expect(mergeSheets([bare], [full])).toEqual([full, bare]);
  });
  it("counts a sheet in both lists once, keeping this browser's copy", () => {
    const edited = { ...full, score: 8 };
    expect(mergeSheets([edited], [full])).toEqual([edited]);
  });
  it("keeps only the newest hundred", () => {
    const many = Array.from({ length: 120 }, (_, i) => ({
      ...bare,
      at: i + 1,
    }));
    const merged = mergeSheets(many, []);
    expect(merged).toHaveLength(100);
    expect(merged[0].at).toBe(120);
  });
});

describe("what to send", () => {
  it("finds the sheets the account lacks", () => {
    expect(missingFrom([full, bare], [full])).toEqual([bare]);
    expect(missingFrom([full], [full, bare])).toEqual([]);
  });
  it("sees whether the merged list changed anything", () => {
    expect(differs([full, bare], [full, bare])).toBe(false);
    expect(differs([full], [full, bare])).toBe(true);
  });
});

describe("what the server would refuse", () => {
  it("accepts the sheets the app writes", () => {
    expect(fitsServerLimits(full)).toBe(true);
    expect(fitsServerLimits(bare)).toBe(true);
    expect(fitsServerLimits({ ...bare, score: 0, total: 0 })).toBe(true);
  });
  it("accepts the edges of every limit", () => {
    expect(fitsServerLimits({ ...bare, score: 1000, total: 1000 })).toBe(true);
    expect(fitsServerLimits({ ...bare, name: "n".repeat(120) })).toBe(true);
    expect(fitsServerLimits({ ...bare, at: 4102444800000 })).toBe(true);
    const fifty = Array.from({ length: 50 }, () => ({
      category: "Verbal",
      right: 1,
      total: 2,
    }));
    expect(fitsServerLimits({ ...bare, parts: fifty })).toBe(true);
  });
  it.each([
    ["a score above the total", { score: 11 }],
    ["a negative score", { score: -1 }],
    ["a score that is not whole", { score: 2.5 }],
    ["more than 1000 questions", { total: 1001, score: 1 }],
    ["more answered than asked", { answered: 11 }],
    ["a long name", { name: "n".repeat(121) }],
    ["a long weakest part", { weakest: "w".repeat(121) }],
    ["a negative time", { at: -1 }],
    ["a time after 2100", { at: 4102444800001 }],
    ["a time that is not whole", { at: 1000.5 }],
  ])("refuses %s", (_label, change) => {
    expect(fitsServerLimits({ ...bare, ...change })).toBe(false);
  });
  it("refuses too many parts or parts that are too big", () => {
    const part = { category: "Verbal", right: 1, total: 2 };
    expect(
      fitsServerLimits({
        ...bare,
        parts: Array.from({ length: 51 }, () => part),
      }),
    ).toBe(false);
    expect(
      fitsServerLimits({
        ...bare,
        parts: [{ category: "x".repeat(7000), right: 1, total: 2 }],
      }),
    ).toBe(false);
  });
  it("counts characters the way the database does, not code units", () => {
    expect(fitsServerLimits({ ...bare, name: "😀".repeat(120) })).toBe(true);
    expect(fitsServerLimits({ ...bare, name: "😀".repeat(121) })).toBe(false);
  });
});
