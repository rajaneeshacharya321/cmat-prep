import { describe, expect, it } from "vitest";
import { todayCount, type Sheet } from "./desk";

describe("today's desk count", () => {
  it("uses local calendar midnight and falls back to total for older sheets", () => {
    const midnight = new Date(2026, 11, 24).getTime();
    const now = new Date(2026, 11, 24, 15).getTime();
    const next = new Date(2026, 11, 25).getTime();
    const sheet = (at: number, answered?: number): Sheet => ({
      at,
      score: 1,
      total: 10,
      weakest: null,
      answered,
    });
    expect(
      todayCount(
        [
          sheet(midnight - 1, 7),
          sheet(midnight, 3),
          sheet(now),
          sheet(next, 8),
        ],
        now,
      ),
    ).toBe(13);
  });
});
