import { describe, expect, it } from "vitest";
import { parseAttempt } from "./attempt";

const valid = {
  paper: "p1",
  left: 1,
  index: 0,
  exam: true,
  answers: [null, 3],
  flags: [false, true],
  seen: [true, false],
};
const parse = (change: object) =>
  parseAttempt(JSON.stringify({ ...valid, ...change }), "p1", 2);

describe("attempt validation boundaries", () => {
  it("accepts the first and last question indexes", () => {
    expect(parse({ index: 0 })).toEqual(valid);
    expect(parse({ index: 1 })?.index).toBe(1);
    expect(parse({ index: -1 })).toBeNull();
    expect(parse({ index: 2 })).toBeNull();
  });

  it("rejects non-finite clocks and invalid answer or flag arrays", () => {
    const raw = JSON.stringify(valid).replace('"left":1', '"left":1e999');
    expect(parseAttempt(raw, "p1", 2)).toBeNull();
    expect(parse({ left: -1 })).toBeNull();
    expect(parse({ answers: [null, "3"] })).toBeNull();
    expect(parse({ flags: [false, 1] })).toBeNull();
    expect(parse({ seen: [true, null] })).toBeNull();
  });
});
