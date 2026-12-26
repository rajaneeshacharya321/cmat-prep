import { describe, expect, it } from "vitest";

import { adToBs, bsMonthDays, bsToAd, formatBs } from "./bs-date";

describe("BS date input validation", () => {
  it("keeps valid first and last days of a month", () => {
    expect(bsToAd({ year: 2083, month: 1, day: 1 })).toBe("2026-04-14");
    expect(bsToAd({ year: 2083, month: 1, day: 31 })).toBe("2026-05-14");
    expect(bsMonthDays(2083, 12)).toBe(30);
  });

  it("rejects invalid BS year and month fields", () => {
    expect(() => bsMonthDays(2083.5, 1)).toThrow(RangeError);
    expect(() => bsMonthDays(2083, 0)).toThrow(RangeError);
    expect(() => bsMonthDays(2083, 13)).toThrow(RangeError);
  });

  it("rejects invalid BS day fields instead of normalizing them", () => {
    expect(() => bsToAd({ year: 2083, month: 1, day: 0 })).toThrow(RangeError);
    expect(() => bsToAd({ year: 2083, month: 1, day: 32 })).toThrow(RangeError);
    expect(() => bsToAd({ year: 2083, month: 1, day: 1.5 })).toThrow(
      RangeError,
    );
  });

  it("supports the last month of the converter's final year", () => {
    expect(bsMonthDays(2090, 12)).toBe(30);
    expect(bsToAd({ year: 2090, month: 12, day: 30 })).toBe("2034-04-13");
  });

  it("preserves the converter error for years outside its supported range", () => {
    expect(() => bsMonthDays(2091, 1)).toThrow(
      /doesn't fall within 2000\/01\/01 - 2090\/12\/30/,
    );
  });

  it("rejects non-finite and invalid AD timestamps", () => {
    for (const timestamp of [
      Number.NaN,
      Number.POSITIVE_INFINITY,
      8.64e15 + 1,
    ]) {
      expect(() => adToBs(timestamp)).toThrow(RangeError);
      expect(() => formatBs(timestamp)).toThrow(RangeError);
    }
  });
});
