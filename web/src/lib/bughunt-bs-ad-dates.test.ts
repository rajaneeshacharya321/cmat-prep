import { describe, expect, it } from "vitest";

import { adToBs, bsMonthDays, bsToAd } from "./bs-date";
import { historyDay } from "./history-dates";
import { pairedCalendarDay } from "./paired-calendar-day";

// Run with TZ set to check another zone. The one expected difference is a zone
// that skipped a whole day, such as Pacific/Kiritimati at the end of 1994.
describe("BS and AD dates, every supported day", () => {
  it("walks the calendar one AD day at a time and converts back", () => {
    const wrong: string[] = [];
    // 1 Baisakh 2000 is 14 April 1943.
    let expected = Date.UTC(1943, 3, 14);
    for (let year = 2000; year <= 2090; year++) {
      for (let month = 1; month <= 12; month++) {
        const days = bsMonthDays(year, month);
        for (let day = 1; day <= days; day++) {
          const want = new Date(expected).toISOString().slice(0, 10);
          const got = bsToAd({ year, month, day });
          const [y, m, d] = want.split("-").map(Number);
          const back = adToBs(new Date(y, m - 1, d, 12).getTime());
          const midnight = adToBs(new Date(y, m - 1, d).getTime());
          if (
            got !== want ||
            back.year !== year ||
            back.month !== month ||
            back.day !== day ||
            midnight.day !== day
          ) {
            wrong.push(
              `${year}-${month}-${day}: ${got}, want ${want}, back ${back.year}-${back.month}-${back.day}`,
            );
          }
          expected += 86_400_000;
        }
      }
    }
    expect({ count: wrong.length, first: wrong.slice(0, 5) }).toEqual({
      count: 0,
      first: [],
    });
  }, 120_000);

  it("gives a day-only history date as written", () => {
    expect(historyDay("2026-12-25")).toBe("25 Dec 2026");
  });

  it("refuses a day that does not exist", () => {
    expect(pairedCalendarDay("2026-02-29")).toBeNull();
    expect(pairedCalendarDay("2026-13-01")).toBeNull();
    expect(pairedCalendarDay("2026-12-00")).toBeNull();
  });

  it("shows only AD outside the calendar table", () => {
    expect(pairedCalendarDay("1943-04-13")).toBe("1943-04-13 AD");
    expect(pairedCalendarDay("1943-04-14")).toContain("BS / 1943-04-14 AD");
    expect(pairedCalendarDay("2100-01-01")).toBe("2100-01-01 AD");
  });
});
