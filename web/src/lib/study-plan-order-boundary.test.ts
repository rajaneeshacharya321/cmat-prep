import { describe, expect, it } from "vitest";
import type { Sheet } from "./desk";
import { orderByNeed } from "./study-plan";

const sheet = (parts: NonNullable<Sheet["parts"]>): Sheet => ({
  at: 1,
  score: 0,
  total: 1,
  weakest: "math",
  parts,
});

describe("study plan ordering boundaries", () => {
  it("ignores impossible scores instead of treating them as evidence", () => {
    const sheets = [
      sheet([
        { category: "math", right: 5, total: 4 },
        { category: "verbal", right: 1, total: 4 },
      ]),
    ];
    expect(orderByNeed(["verbal", "math"], sheets)).toEqual(["math", "verbal"]);
  });

  it("uses only the first five sheets with parts", () => {
    const sheets = Array.from({ length: 5 }, () =>
      sheet([{ category: "math", right: 0, total: 4 }]),
    );
    sheets.push(sheet([{ category: "verbal", right: 0, total: 4 }]));
    expect(orderByNeed(["math", "verbal"], sheets)).toEqual(["verbal", "math"]);
  });
});
