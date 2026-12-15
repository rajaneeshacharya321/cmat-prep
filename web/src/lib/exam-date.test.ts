import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  EXAM_DATE_AT_KEY,
  EXAM_DATE_KEY,
  applyExamDate,
  countdown,
  dayOf,
  daysUntil,
  readCalendar,
  readExamDate,
  readExamDateAt,
  saveCalendar,
  saveExamDate,
  watchExamDate,
} from "./exam-date";
import { stubBlockedStorage, stubBrowser } from "./test-support";

describe("exam date", () => {
  it("reads only real days", () => {
    expect(dayOf("2027-01-25")).toBe(new Date(2027, 0, 25).getTime());
    expect(dayOf("2027-02-30")).toBeNull();
    expect(dayOf("25/01/2027")).toBeNull();
    expect(dayOf(null)).toBeNull();
  });
  it("counts calendar days, whatever the hour", () => {
    const late = new Date(2026, 11, 13, 23, 50).getTime();
    expect(daysUntil(new Date(2026, 11, 12).getTime(), late)).toBe(-1);
    expect(daysUntil(new Date(2026, 11, 13).getTime(), late)).toBe(0);
    expect(daysUntil(new Date(2026, 11, 14).getTime(), late)).toBe(1);
    expect(daysUntil(new Date(2027, 0, 25).getTime(), late)).toBe(43);
  });
  it("words the days left", () => {
    expect(countdown(43)).toBe("43 days to go");
    expect(countdown(1)).toBe("1 day to go");
    expect(countdown(0)).toBe("Exam day. Good luck.");
    expect(countdown(-3)).toBe("That day has passed");
  });
});

describe("exam date saved in the browser", () => {
  let items: Map<string, string>;

  beforeEach(() => {
    items = stubBrowser();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(5000);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("keeps the date with the moment it was saved", () => {
    saveExamDate("2027-01-25");
    expect(items.get(EXAM_DATE_KEY)).toBe("2027-01-25");
    expect(items.get(EXAM_DATE_AT_KEY)).toBe("5000");
    expect(readExamDate()).toBe("2027-01-25");
    expect(readExamDateAt()).toBe(5000);
  });
  it("stamps every change with the moment it was made", () => {
    saveExamDate("2027-01-25");
    vi.setSystemTime(9000);
    saveExamDate("2027-02-10");
    expect(readExamDate()).toBe("2027-02-10");
    expect(readExamDateAt()).toBe(9000);
  });
  it("stamps taking the date off too, so the account hears of it", () => {
    saveExamDate("2027-01-25");
    vi.setSystemTime(7000);
    saveExamDate(null);
    expect(items.has(EXAM_DATE_KEY)).toBe(false);
    expect(readExamDate()).toBeNull();
    expect(readExamDateAt()).toBe(7000);
  });
  it("keeps the account's own moment when the sync applies its date", () => {
    applyExamDate("2027-02-10", 200);
    expect(readExamDate()).toBe("2027-02-10");
    expect(readExamDateAt()).toBe(200);
  });
  it("reads back only a real day", () => {
    items.set(EXAM_DATE_KEY, "2027-02-30");
    expect(readExamDate()).toBeNull();
    items.set(EXAM_DATE_KEY, "soon");
    expect(readExamDate()).toBeNull();
  });
  it("reads a moment that is missing or not a positive number as 0", () => {
    expect(readExamDateAt()).toBe(0);
    for (const stored of ["abc", "-5", "0", "Infinity"]) {
      items.set(EXAM_DATE_AT_KEY, stored);
      expect(readExamDateAt()).toBe(0);
    }
    items.set(EXAM_DATE_AT_KEY, "1796000000000");
    expect(readExamDateAt()).toBe(1796000000000);
  });
  it("tells watchers when the date changes, until they stop watching", () => {
    const notify = vi.fn();
    const stop = watchExamDate(notify);
    saveExamDate("2027-01-25");
    expect(notify).toHaveBeenCalledTimes(1);
    applyExamDate(null, 200);
    expect(notify).toHaveBeenCalledTimes(2);
    // Another tab changed it.
    window.dispatchEvent(new Event("storage"));
    expect(notify).toHaveBeenCalledTimes(3);
    stop();
    saveExamDate("2027-02-10");
    window.dispatchEvent(new Event("storage"));
    expect(notify).toHaveBeenCalledTimes(3);
  });
  it("opens the boxes in the calendar used last, BS to begin with", () => {
    expect(readCalendar()).toBe("bs");
    saveCalendar("ad");
    expect(readCalendar()).toBe("ad");
    saveCalendar("bs");
    expect(readCalendar()).toBe("bs");
  });
});

describe("exam date when the browser blocks storage", () => {
  beforeEach(() => {
    stubBlockedStorage();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("falls back to no date, no moment and BS", () => {
    expect(readExamDate()).toBeNull();
    expect(readExamDateAt()).toBe(0);
    expect(readCalendar()).toBe("bs");
  });
  it("saves without throwing", () => {
    expect(() => saveExamDate("2027-01-25")).not.toThrow();
    expect(() => saveExamDate(null)).not.toThrow();
    expect(() => saveCalendar("ad")).not.toThrow();
  });
});
