import { describe, expect, it } from "vitest";
import { countdown, dayOf, daysUntil } from "./exam-date";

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
