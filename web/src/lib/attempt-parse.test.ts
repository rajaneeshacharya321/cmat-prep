import { describe, expect, it } from "vitest";

import { paperId, parseAttempt, type Attempt } from "./attempt";

const good: Attempt = {
  paper: "p",
  left: 60,
  index: 1,
  exam: false,
  answers: [0, null],
  flags: [false, true],
  seen: [true, false],
};
const parse = (change: object) =>
  parseAttempt(JSON.stringify({ ...good, ...change }), "p", 2);

describe("parseAttempt", () => {
  it("reads back a good attempt", () => {
    expect(parse({})).toEqual(good);
  });

  it.each([
    ["another paper", { paper: "q" }],
    ["a clock that has run out", { left: 0 }],
    ["a clock that is not a number", { left: "60" }],
    ["an index past the end", { index: 2 }],
    ["a negative index", { index: -1 }],
    ["a fractional index", { index: 0.5 }],
    ["an answer out of range", { answers: [4, null] }],
    ["the wrong number of answers", { answers: [0] }],
    ["a flag that is not true or false", { flags: [0, 1] }],
    ["no seen list", { seen: undefined }],
    ["no exam mode", { exam: undefined }],
  ])("drops %s", (_, change) => {
    expect(parse(change)).toBeNull();
  });

  it("drops an empty or broken store", () => {
    for (const raw of [null, "", "{", "3", "null", "[]"]) {
      expect(parseAttempt(raw, "p", 2)).toBeNull();
    }
  });
});

describe("paperId", () => {
  it("changes when a question changes", () => {
    expect(paperId(["a", "b"])).toBe(paperId(["a", "b"]));
    expect(paperId(["a", "b"])).not.toBe(paperId(["a", "c"]));
  });
});
