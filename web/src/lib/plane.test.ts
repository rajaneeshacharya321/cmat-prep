import { describe, expect, it } from "vitest";

import {
  crumpleShape,
  fly,
  gone,
  launch,
  shouldThrow,
  tossArc,
  type Flight,
} from "./plane";

const view = { width: 1200, height: 800 };
const plane: Flight = {
  x: 500,
  y: 300,
  vx: 170,
  vy: 0,
  dir: 1,
  age: 0,
  spin: 0,
  interest: 3,
  patience: 4,
};

function seconds(flight: Flight, count: number, x?: number, y?: number) {
  let next = flight;
  for (let i = 0; i < count * 60; i++) {
    const pointer =
      x === undefined || y === undefined ? null : { x, y, vx: 0, vy: 0 };
    next = fly(next, 1 / 60, view, pointer);
  }
  return next;
}

describe("the paper plane", () => {
  it("crosses the screen and leaves it", () => {
    const start = launch(view, 1, () => 0.5);
    expect(gone(start, view)).toBe(false);
    expect(gone(seconds(start, 12), view)).toBe(true);
  });

  it("waits under the pointer so it can be caught", () => {
    const next = seconds(plane, 1, 520, 300);
    expect(Math.abs(next.x - 520)).toBeLessThan(60);
    expect(Math.abs(next.vx)).toBeLessThan(5);
  });

  it("does not park under a pointer left lying there", () => {
    expect(gone(seconds(plane, 30, 520, 300), view)).toBe(true);
  });

  it("tumbles in the breeze of a fast pointer", () => {
    const pointer = { x: 560, y: 370, vx: 0, vy: -2000 };
    const next = fly(plane, 1 / 60, view, pointer);
    expect(next.spin).toBeGreaterThan(0);
    expect(next.vy).toBeLessThan(0);
  });

  it("gets curious about a slow pointer, but not for ever", () => {
    const next = seconds(plane, 1, 500, 500);
    expect(next.y).toBeGreaterThan(seconds(plane, 1).y);
    expect(seconds(plane, 30, 500, 500).interest).toBeLessThanOrEqual(0);
  });
});

describe("throwing the note away", () => {
  it("needs a real drag, a fling or an edge", () => {
    expect(shouldThrow({ dx: 10, vx: 2000, x: 600 }, 1200)).toBe(false);
    expect(shouldThrow({ dx: 80, vx: 0, x: 600 }, 1200)).toBe(false);
    expect(shouldThrow({ dx: -140, vx: 0, x: 600 }, 1200)).toBe(true);
    expect(shouldThrow({ dx: 60, vx: 900, x: 600 }, 1200)).toBe(true);
    expect(shouldThrow({ dx: -60, vx: 0, x: 20 }, 1200)).toBe(true);
  });

  it("starts flat and ends jagged", () => {
    expect(crumpleShape(0).startsWith("polygon(0.0% 0.0%,")).toBe(true);
    expect(crumpleShape(1).startsWith("polygon(20.0% 20.0%,")).toBe(true);
  });

  it("arcs from the hand to the bin", () => {
    const frames = tossArc({ x: 600, y: 400 }, { x: 60, y: 700 });
    expect(frames[0]).toMatchObject({ x: 600, y: 400 });
    expect(frames.at(-1)).toMatchObject({ x: 60, y: 700, offset: 1 });
    expect(frames[12].y).toBeLessThan(550);
  });
});
