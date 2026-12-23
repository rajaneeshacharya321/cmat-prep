import { describe, expect, it } from "vitest";
import { readBefore } from "./attempts-history";
import { weakSpots, type Sheet } from "./desk";

describe("weak spots", () => {
  it("leaves out counts no sheet can have", () => {
    const sheet: Sheet = {
      at: 1,
      score: 1,
      total: 2,
      weakest: null,
      parts: [
        { category: "English", right: 9, total: 2 },
        { category: "Maths", right: -3, total: 2 },
        { category: "Logic", right: 1, total: 2 },
      ],
    };
    expect(weakSpots([sheet])).toEqual([
      { category: "Logic", right: 1, total: 2 },
    ]);
  });
});

describe("history cursor", () => {
  it("refuses a day the month does not have", () => {
    expect(readBefore("2026-02-30T10:00:00Z")).toBeUndefined();
    expect(readBefore("2026-04-31T10:00:00.123456Z")).toBeUndefined();
    expect(readBefore("2028-02-29T23:59:59.999999Z")).toBe(
      "2028-02-29T23:59:59.999999Z",
    );
  });
});
