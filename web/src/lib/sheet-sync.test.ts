import { describe, expect, it } from "vitest";
import type { Sheet } from "./desk";
import {
  differs,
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
