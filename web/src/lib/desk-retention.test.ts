import { afterEach, describe, expect, it, vi } from "vitest";
import { parseSheets, readSheetsRaw, saveSheet, SHEET_KEEP } from "./desk";
import { stubBlockedStorage, stubBrowser } from "./test-support";

afterEach(() => vi.unstubAllGlobals());

describe("desk sheet retention", () => {
  it("keeps the newest 100 sheets when another is saved", () => {
    stubBrowser();
    for (let at = 1; at <= SHEET_KEEP + 1; at++) {
      expect(saveSheet({ at, score: 1, total: 2, weakest: null })).toBe(true);
    }
    const sheets = parseSheets(readSheetsRaw());
    expect(sheets).toHaveLength(SHEET_KEEP);
    expect(sheets[0].at).toBe(SHEET_KEEP + 1);
    expect(sheets.at(-1)?.at).toBe(2);
  });

  it("drops malformed sheets while preserving valid records", () => {
    const valid = { at: 1, score: 1, total: 2, weakest: null };
    const raw = JSON.stringify([
      valid,
      null,
      { ...valid, at: "bad" },
      { ...valid, score: "1" },
    ]);
    expect(parseSheets(raw)).toEqual([valid]);
    expect(parseSheets("{")).toEqual([]);
  });

  it("reports a failed save when storage is blocked", () => {
    stubBlockedStorage();
    expect(saveSheet({ at: 1, score: 1, total: 2, weakest: null })).toBe(false);
  });
});
