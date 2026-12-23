// T-075 (part): BS and AD agree on every day around the exam years.
import { describe, expect, it } from "vitest";

import { adToBs, bsMonthDays, bsToAd } from "./bs-date";

describe("BS and AD round trip", () => {
  it("gives back every day of BS 2082 to 2085, one AD day after another", () => {
    const wrong: string[] = [];
    let previous: number | null = null;
    for (let year = 2082; year <= 2085; year += 1) {
      for (let month = 1; month <= 12; month += 1) {
        const days = bsMonthDays(year, month);
        expect(days).toBeGreaterThanOrEqual(29);
        expect(days).toBeLessThanOrEqual(32);
        for (let day = 1; day <= days; day += 1) {
          const ad = bsToAd({ year, month, day });
          const utc = Date.parse(ad);
          if (previous !== null && utc - previous !== 86400000) {
            wrong.push(`gap before ${ad}`);
          }
          previous = utc;
          const [y = 0, m = 0, d = 0] = ad.split("-").map(Number);
          const back = adToBs(new Date(y, m - 1, d).getTime());
          if (back.year !== year || back.month !== month || back.day !== day) {
            wrong.push(`${year}-${month}-${day} -> ${ad}`);
          }
        }
      }
    }
    expect(wrong).toEqual([]);
  });
});
