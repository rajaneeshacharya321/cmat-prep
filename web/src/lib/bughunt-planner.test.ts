import { describe, expect, it } from "vitest";

import type { Sheet } from "./desk";
import { orderByNeed } from "./study-plan";

const sheet = (parts: Sheet["parts"]): Sheet => ({
  at: 0,
  score: 0,
  total: 10,
  weakest: null,
  parts,
});

describe("study plan with a damaged saved record", () => {
  it("ignores a part with more right answers than questions", () => {
    const sheets = [
      sheet([
        { category: "A", right: 2, total: 10 },
        { category: "B", right: 5, total: 10 },
      ]),
      sheet([{ category: "A", right: 90, total: 10 }]),
    ];
    expect(orderByNeed(["B", "A"], sheets)).toEqual(["A", "B"]);
  });
});
