import { describe, expect, it } from "vitest";
import { adToBs, bsMonthDays, bsToAd, formatBs } from "./bs-date";

// Published days (Hamro Patro's holiday list and new year news, read 13 December
// 2026), so that a wrong table in the library fails here.
const published = [
  ["2026-04-14", 2083, 1, 1],
  ["2026-09-19", 2083, 6, 3],
  ["2026-12-04", 2083, 8, 18],
  ["2027-04-06", 2083, 12, 23],
] as const;

describe("Nepali calendar", () => {
  it("matches published days both ways", () => {
    for (const [ad, year, month, day] of published) {
      expect(bsToAd({ year, month, day })).toBe(ad);
      const [y, m, d] = ad.split("-").map(Number);
      const time = new Date(y, m - 1, d).getTime();
      expect(adToBs(time)).toEqual({ year, month, day });
    }
  });
  it("knows how long a month is", () => {
    expect(bsMonthDays(2083, 1)).toBe(31);
  });
  it("words a date", () => {
    const time = new Date(2026, 11, 4).getTime();
    expect(formatBs(time)).toBe("18 Mangsir 2083");
  });
});
