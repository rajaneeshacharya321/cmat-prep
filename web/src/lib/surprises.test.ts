import { describe, expect, it } from "vitest";

import { surpriseAt, surprises } from "./surprises";

describe("surprise me", () => {
  it("shows every surprise before repeating one", () => {
    const seen = surprises.map((_, press) => surpriseAt(press).id);
    expect(new Set(seen).size).toBe(surprises.length);
    expect(surpriseAt(surprises.length)).toBe(surpriseAt(0));
  });
});
