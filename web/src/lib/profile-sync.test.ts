import { describe, expect, it } from "vitest";
import { resolveExamDate } from "./profile-sync";

const NOW = 5000;

describe("exam date sync", () => {
  it("does nothing when neither side has anything", () => {
    expect(resolveExamDate({ date: null, at: 0 }, null, NOW)).toEqual({
      action: "none",
    });
  });
  it("sends a date the account has never seen, stamping an old one with now", () => {
    expect(resolveExamDate({ date: "2027-01-25", at: 0 }, null, NOW)).toEqual({
      action: "push",
      date: "2027-01-25",
      at: NOW,
    });
    expect(resolveExamDate({ date: "2027-01-25", at: 900 }, null, NOW)).toEqual(
      { action: "push", date: "2027-01-25", at: 900 },
    );
  });
  it("sends a date that was taken off before the account had a row", () => {
    expect(resolveExamDate({ date: null, at: 900 }, null, NOW)).toEqual({
      action: "push",
      date: null,
      at: 900,
    });
  });
  it("takes the account's date when it is newer", () => {
    expect(
      resolveExamDate(
        { date: "2027-01-25", at: 100 },
        { date: "2027-02-10", at: 200 },
        NOW,
      ),
    ).toEqual({ action: "pull", date: "2027-02-10", at: 200 });
  });
  it("takes the account's empty date when that is newer", () => {
    expect(
      resolveExamDate(
        { date: "2027-01-25", at: 100 },
        { date: null, at: 200 },
        NOW,
      ),
    ).toEqual({ action: "pull", date: null, at: 200 });
  });
  it("sends this browser's date when it is newer", () => {
    expect(
      resolveExamDate(
        { date: "2027-02-10", at: 300 },
        { date: "2027-01-25", at: 200 },
        NOW,
      ),
    ).toEqual({ action: "push", date: "2027-02-10", at: 300 });
  });
  it("lets the account win over a date that was never stamped", () => {
    expect(
      resolveExamDate(
        { date: "2027-01-25", at: 0 },
        { date: "2027-02-10", at: 200 },
        NOW,
      ),
    ).toEqual({ action: "pull", date: "2027-02-10", at: 200 });
  });
  it("does nothing when both are from the same moment", () => {
    expect(
      resolveExamDate(
        { date: "2027-01-25", at: 200 },
        { date: "2027-01-25", at: 200 },
        NOW,
      ),
    ).toEqual({ action: "none" });
  });
});
