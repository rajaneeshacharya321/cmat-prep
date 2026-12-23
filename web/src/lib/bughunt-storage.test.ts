import { describe, expect, it } from "vitest";
import { parseAttempt } from "./attempt";
import { paperOf } from "./sample-test";

describe("saved attempt", () => {
  it("is another paper when the options move", () => {
    const before = [{ prompt: "2 + 2?", options: ["3", "4", "5", "6"] }];
    const after = [{ prompt: "2 + 2?", options: ["4", "3", "5", "6"] }];
    expect(paperOf(after)).not.toBe(paperOf(before));
  });

  it("drops a clock that would never run out", () => {
    const raw =
      '{"paper":"p","left":1e999,"index":0,"exam":false,' +
      '"answers":[null],"flags":[false],"seen":[true]}';
    expect(parseAttempt(raw, "p", 1)).toBeNull();
  });
});
