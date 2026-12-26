import { describe, expect, it } from "vitest";
import { localCalendarDay } from "./local-calendar-day";

describe("local calendar day", () => {
  it("uses the local day on both sides of midnight", () => {
    expect(localCalendarDay(new Date(2026, 3, 14, 0, 1))).toBe(
      "१ वैशाख २०८३ BS / 2026-04-14 AD",
    );
    expect(localCalendarDay(new Date(2026, 3, 13, 23, 59))).toContain(
      " / 2026-04-13 AD",
    );
  });

  it("handles invalid dates and days outside the BS table", () => {
    expect(localCalendarDay(new Date(NaN))).toBeNull();
    expect(localCalendarDay(new Date(1800, 0, 1))).toBe("1800-01-01 AD");
  });
});
