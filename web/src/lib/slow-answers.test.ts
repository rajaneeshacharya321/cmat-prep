import { describe, expect, it } from "vitest";
import { slowAnswers } from "./slow-answers";

const view = (seconds: (number | null | undefined)[], minutes = 4) => ({
  startedAt: "2026-12-24T10:00:00.000Z",
  endsAt: new Date(
    Date.parse("2026-12-24T10:00:00.000Z") + minutes * 60_000,
  ).toISOString(),
  questions: seconds.map((secondsSpent) => ({ secondsSpent })),
});

describe("slow answers", () => {
  it("lists questions over one and a half times their share", () => {
    // Four questions in four minutes: 60 s each, slow above 90 s.
    expect(slowAnswers(view([91, 90, 30, 200]))).toEqual({
      each: 60,
      numbers: [1, 4],
    });
  });

  it("does not call an untimed question slow", () => {
    expect(slowAnswers(view([null, undefined]))?.numbers).toEqual([]);
  });

  it("says nothing when the length or the questions are unusable", () => {
    expect(slowAnswers(view([], 4))).toBeNull();
    expect(slowAnswers(view([10], 0))).toBeNull();
    expect(slowAnswers({ ...view([10]), endsAt: "soon" })).toBeNull();
  });
});
