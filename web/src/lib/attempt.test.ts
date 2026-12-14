import { describe, expect, it } from "vitest";
import { type Attempt, paperId, parseAttempt } from "./attempt";

const attempt: Attempt = {
  paper: "p1",
  left: 100,
  index: 1,
  exam: false,
  answers: [0, null, 3],
  flags: [false, true, false],
  seen: [true, true, false],
};
const raw = (change: object = {}) => JSON.stringify({ ...attempt, ...change });

describe("attempt", () => {
  it("reads back what was saved", () => {
    expect(parseAttempt(raw(), "p1", 3)).toEqual(attempt);
  });
  it("drops an attempt it cannot use", () => {
    const broken = [
      null,
      "{oops",
      "7",
      raw({ left: 0 }),
      raw({ index: 3 }),
      raw({ index: 0.5 }),
      raw({ exam: "yes" }),
      raw({ answers: [0, 4, null] }),
      raw({ flags: [false] }),
      raw({ seen: null }),
    ];
    for (const item of broken) expect(parseAttempt(item, "p1", 3)).toBeNull();
    expect(parseAttempt(raw(), "p2", 3)).toBeNull();
    expect(parseAttempt(raw(), "p1", 4)).toBeNull();
  });
  it("tells papers apart", () => {
    expect(paperId(["a", "b"])).toBe(paperId(["a", "b"]));
    expect(paperId(["a", "b"])).not.toBe(paperId(["a", "c"]));
  });
});
