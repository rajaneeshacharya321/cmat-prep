import { describe, expect, it } from "vitest";
import { planDayLabel } from "./study-plan";

describe("study plan label calendar boundaries", () => {
  it.each([
    ["2027-01-03", "Sunday"],
    ["2027-01-04", "Monday"],
    ["2027-01-05", "Tuesday"],
    ["2027-01-06", "Wednesday"],
    ["2027-01-07", "Thursday"],
    ["2027-01-08", "Friday"],
    ["2027-01-09", "Saturday"],
  ])("labels %s as %s", (date, expected) => {
    const now = new Date(2027, 0, 1, 12).getTime();
    expect(planDayLabel(date, now)).toBe(expected);
  });

  it("keeps the current day label through the end of the local day", () => {
    const beforeMidnight = new Date(2027, 0, 1, 23, 59, 59).getTime();
    expect(planDayLabel("2027-01-01", beforeMidnight)).toBe("Today");
    expect(planDayLabel("2027-01-02", beforeMidnight)).toBe("Tomorrow");
  });

  it("advances Today and Tomorrow at local midnight", () => {
    const afterMidnight = new Date(2027, 0, 2, 0, 0, 1).getTime();
    expect(planDayLabel("2027-01-02", afterMidnight)).toBe("Today");
    expect(planDayLabel("2027-01-03", afterMidnight)).toBe("Tomorrow");
  });

  it("preserves impossible calendar dates instead of inventing a weekday", () => {
    const now = new Date(2027, 1, 28, 12).getTime();
    expect(planDayLabel("2027-02-29", now)).toBe("2027-02-29");
  });
});
