import { describe, expect, it } from "vitest";
import { bsToAd, bsMonthDays } from "./bs-date";
import { pairedCalendarDay } from "./paired-calendar-day";

describe("paired calendar days", () => {
  it("shows the BS and original AD day", () => {
    expect(pairedCalendarDay("2026-04-14")).toBe(
      "१ वैशाख २०८३ BS / 2026-04-14 AD",
    );
    expect(pairedCalendarDay("2026-12-04")).toBe(
      "१८ मंसिर २०८३ BS / 2026-12-04 AD",
    );
  });

  it("handles the first and last supported BS days", () => {
    const first = bsToAd({ year: 2000, month: 1, day: 1 });
    const last = bsToAd({ year: 2090, month: 12, day: bsMonthDays(2090, 12) });
    expect(pairedCalendarDay(first)).toBe(`१ वैशाख २००० BS / ${first} AD`);
    expect(pairedCalendarDay(last)).toMatch(/चैत २०९० BS \/ /);
  });

  it("keeps valid AD dates outside the BS table and rejects malformed dates", () => {
    expect(pairedCalendarDay("1800-01-01")).toBe("1800-01-01 AD");
    for (const value of [
      "2026-02-30",
      "2026-13-01",
      "2026-1-01",
      "",
      "2026-01-01T00:00:00Z",
    ]) {
      expect(pairedCalendarDay(value)).toBeNull();
    }
    expect(pairedCalendarDay("2024-02-29")).toContain(" / 2024-02-29 AD");
  });
});
