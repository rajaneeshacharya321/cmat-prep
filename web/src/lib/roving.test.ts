import { describe, expect, it } from "vitest";
import { nextStop, stopIndex } from "./roving";

describe("nextStop", () => {
  it("moves both ways and wraps", () => {
    expect(nextStop("ArrowRight", 3, 4)).toBe(0);
    expect(nextStop("ArrowDown", 0, 4)).toBe(1);
    expect(nextStop("ArrowLeft", 0, 4)).toBe(3);
    expect(nextStop("ArrowUp", 2, 4)).toBe(1);
  });

  it("goes to the ends", () => {
    expect(nextStop("Home", 2, 4)).toBe(0);
    expect(nextStop("End", 0, 4)).toBe(3);
  });

  it("leaves other presses and empty groups alone", () => {
    expect(nextStop("a", 1, 4)).toBeNull();
    expect(nextStop("Tab", 1, 4)).toBeNull();
    expect(nextStop("ArrowRight", -1, 4)).toBeNull();
    expect(nextStop("ArrowRight", 0, 0)).toBeNull();
  });
});

describe("stopIndex", () => {
  it("is the chosen answer, or the first", () => {
    expect([0, 1, 2, 3].map((i) => stopIndex(i, 2))).toEqual([-1, -1, 0, -1]);
    expect([0, 1].map((i) => stopIndex(i, null))).toEqual([0, -1]);
  });
});
