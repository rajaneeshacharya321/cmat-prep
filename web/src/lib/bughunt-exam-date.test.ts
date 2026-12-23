import { describe, expect, it } from "vitest";

import { bsMonthDays, formatBs } from "./bs-date";
import {
  dayOf,
  EXAM_DATE_MAX,
  EXAM_DATE_MIN,
  usableExamDate,
} from "./exam-date";

describe("exam dates the desk can show", () => {
  it("writes both ends of the range in BS", () => {
    for (const date of [EXAM_DATE_MIN, EXAM_DATE_MAX]) {
      const day = dayOf(date) as number;
      expect(usableExamDate(date)).toBe(true);
      expect(() => formatBs(day)).not.toThrow();
    }
    expect(() => bsMonthDays(2090, 9)).not.toThrow();
  });

  it("refuses a year the BS converter cannot write", () => {
    expect(usableExamDate("2040-05-01")).toBe(false);
    expect(usableExamDate("1900-05-01")).toBe(false);
    expect(usableExamDate(null)).toBe(false);
    expect(usableExamDate("2027-02-30")).toBe(false);
  });
});
