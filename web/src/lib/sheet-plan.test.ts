import { describe, expect, it } from "vitest";

import {
  drawDelay,
  MARK_BUDGET,
  markPlan,
  penFrames,
  scanTime,
  TIMING,
} from "./sheet-effects";

describe("the pen's pace", () => {
  it("keeps the base pace on a short sheet", () => {
    expect(markPlan(4)).toEqual({ slot: TIMING.slot, draw: TIMING.draw });
    expect(markPlan(8)).toEqual({ slot: TIMING.slot, draw: TIMING.draw });
  });

  it("speeds up on a long sheet so the marking stays short", () => {
    const plan = markPlan(100);
    expect(plan.slot).toBeLessThan(TIMING.slot);
    expect(plan.draw).toBeLessThan(plan.slot);
    expect(100 * plan.slot).toBeLessThanOrEqual(MARK_BUDGET);
  });

  it("never stalls on an empty or huge sheet", () => {
    expect(markPlan(0).slot).toBe(TIMING.slot);
    const huge = markPlan(10000);
    expect(huge.slot).toBeGreaterThan(0);
    expect(huge.draw).toBeGreaterThan(0);
    expect(huge.draw).toBeLessThan(huge.slot);
  });
});

describe("the laser", () => {
  it("keeps the base time on a short sheet and takes longer on a tall one", () => {
    expect(scanTime(4)).toBe(TIMING.scan);
    expect(scanTime(25)).toBeGreaterThan(TIMING.scan);
    expect(scanTime(1000)).toBeLessThanOrEqual(2800);
  });
});

describe("the pen on a long sheet", () => {
  const plan = markPlan(100);
  const marks = Array.from({ length: 100 }, (_, i) => ({
    x: 100,
    y: 20 + i * 3,
    right: i % 2 === 0,
  }));
  const { frames, duration } = penFrames(marks, 600, plan, 20);

  it("moves forward in time and ends after the last mark", () => {
    const offsets = frames.map((frame) => frame.offset);
    expect(offsets).toEqual([...offsets].sort((a, b) => a - b));
    expect(offsets[0]).toBe(0);
    expect(offsets.at(-1)).toBe(1);
    expect(duration).toBe(100 * plan.slot + 200);
    expect(drawDelay(99, plan) + plan.draw).toBeLessThan(duration);
  });

  it("draws inside the smaller mark box", () => {
    expect(frames[1].x).toBeCloseTo(100 + (6 * 20) / 48);
    expect(frames[1].y).toBeCloseTo(20 + (26 * 20) / 48);
  });
});

describe("the base pace", () => {
  it("is unchanged when no plan is given", () => {
    expect(drawDelay(2)).toBe(2 * TIMING.slot + (TIMING.slot - TIMING.draw));
  });
});
