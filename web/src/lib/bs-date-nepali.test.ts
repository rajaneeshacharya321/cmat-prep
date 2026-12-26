import { describe, expect, it } from "vitest";
import { bsMonthDays } from "./bs-date";
import {
  formatNepaliBs,
  formatNepaliBsDay,
  NEPALI_BS_MONTHS,
} from "./bs-date-nepali";

describe("Nepali BS date formatting", () => {
  it("formats all months in calendar order with Devanagari digits", () => {
    const names = [
      "वैशाख",
      "जेठ",
      "असार",
      "साउन",
      "भदौ",
      "असोज",
      "कात्तिक",
      "मंसिर",
      "पुस",
      "माघ",
      "फागुन",
      "चैत",
    ];
    expect(NEPALI_BS_MONTHS).toEqual(names);
    names.forEach((name, i) => {
      expect(formatNepaliBsDay({ year: 2083, month: i + 1, day: 18 })).toBe(
        `१८ ${name} २०८३`,
      );
    });
  });

  it("converts a local AD day using the shared calendar", () => {
    expect(formatNepaliBs(new Date(2026, 11, 4, 12).getTime())).toBe(
      "१८ मंसिर २०८३",
    );
  });

  it("accepts the first and last supported calendar days", () => {
    expect(formatNepaliBsDay({ year: 2000, month: 1, day: 1 })).toBe(
      "१ वैशाख २०००",
    );
    const last = bsMonthDays(2090, 12);
    expect(formatNepaliBsDay({ year: 2090, month: 12, day: last })).toBe(
      `${String(last).replace(/[0-9]/g, (d) => "०१२३४५६७८९"[Number(d)])} चैत २०९०`,
    );
  });

  it("rejects invalid and unsupported days", () => {
    for (const date of [
      { year: 1999, month: 12, day: 1 },
      { year: 2091, month: 1, day: 1 },
      { year: 2083, month: 0, day: 1 },
      { year: 2083, month: 13, day: 1 },
      { year: 2083, month: 1, day: 0 },
      { year: 2083, month: 1, day: 32 },
      { year: 2083, month: 1, day: 1.5 },
    ]) {
      expect(() => formatNepaliBsDay(date)).toThrow();
    }
    expect(() => formatNepaliBs(NaN)).toThrow();
    expect(() => formatNepaliBs(new Date(1800, 0, 1).getTime())).toThrow();
  });
});
