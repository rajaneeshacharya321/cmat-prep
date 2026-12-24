import { afterEach, describe, expect, it, vi } from "vitest";
import {
  applyExamDate,
  EXAM_DATE_MAX,
  EXAM_DATE_MIN,
  readExamDate,
  usableExamDate,
  watchExamDate,
} from "./exam-date";
import { stubBlockedStorage, stubBrowser } from "./test-support";

afterEach(() => vi.unstubAllGlobals());

describe("personal date boundaries", () => {
  it("accepts the supported endpoints but not adjacent days", () => {
    expect(usableExamDate(EXAM_DATE_MIN)).toBe(true);
    expect(usableExamDate(EXAM_DATE_MAX)).toBe(true);
    expect(usableExamDate("1943-12-31")).toBe(false);
    expect(usableExamDate("2034-01-01")).toBe(false);
  });

  it("does not notify for an identical stored date and timestamp", () => {
    stubBrowser();
    const notify = vi.fn();
    const stop = watchExamDate(notify);
    applyExamDate("2027-01-25", 100);
    applyExamDate("2027-01-25", 100);
    expect(notify).toHaveBeenCalledTimes(1);
    stop();
  });

  it("does not notify on a blocked write", () => {
    stubBlockedStorage();
    const notify = vi.fn();
    const stop = watchExamDate(notify);
    applyExamDate("2027-01-25", 100);
    expect(readExamDate()).toBeNull();
    expect(notify).not.toHaveBeenCalled();
    stop();
  });
});
