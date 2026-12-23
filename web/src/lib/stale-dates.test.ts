import { describe, expect, it } from "vitest";
import { mockFormat } from "./exam-settings";
import { dateAlerts, dateProblems } from "./stale-dates";

// 21 December 2026, mid-afternoon local time.
const now = new Date(2026, 11, 21, 15, 0).getTime();

describe("dateProblems", () => {
  it("allows a check that is exactly 30 days old", () => {
    expect(dateProblems({ id: "a", checkedOn: "2026-11-21" }, now)).toEqual([]);
  });

  it("raises stale at 31 days", () => {
    expect(dateProblems({ id: "a", checkedOn: "2026-11-20" }, now)).toEqual([
      "stale",
    ]);
  });

  it("keeps an event until its day is over", () => {
    const item = { id: "a", checkedOn: "2026-12-21", eventOn: "2026-12-21" };
    expect(dateProblems(item, now)).toEqual([]);
    expect(dateProblems({ ...item, eventOn: "2026-12-20" }, now)).toEqual([
      "event-passed",
    ]);
  });

  it("reports dates that are not real or not yet possible", () => {
    expect(dateProblems({ id: "a", checkedOn: "2026-02-30" }, now)).toEqual([
      "bad-date",
    ]);
    expect(dateProblems({ id: "a", checkedOn: "2026-12-22" }, now)).toEqual([
      "checked-in-future",
    ]);
    expect(
      dateProblems({ id: "a", checkedOn: "2026-12-21", eventOn: "" }, now),
    ).toEqual(["bad-date"]);
  });
});

describe("dateAlerts", () => {
  it("names each item that needs a look", () => {
    const items = [
      { id: "fresh", checkedOn: "2026-12-20" },
      { id: "old", checkedOn: "2026-10-01", eventOn: "2026-10-15" },
    ];
    expect(dateAlerts(items, now)).toEqual([
      { id: "old", problem: "stale" },
      { id: "old", problem: "event-passed" },
    ]);
  });

  it("alerts on the exam settings once they are 31 days old", () => {
    const [year, month, day] = mockFormat.checkedOn.split("-").map(Number);
    const later = new Date(year, month - 1, day + 31, 12).getTime();
    const item = { id: "mock-format", checkedOn: mockFormat.checkedOn };
    expect(dateAlerts([item], later)).toEqual([
      { id: "mock-format", problem: "stale" },
    ]);
  });
});
