import { describe, expect, it } from "vitest";
import {
  homeShot,
  markKeys,
  project,
  reach,
  restShot,
  scanKeys,
  shotTransform,
  sweepTime,
} from "./strip-camera";

const views = [
  { width: 1440, height: 730 },
  { width: 1280, height: 900 },
  { width: 360, height: 740 },
];
const stripFor = (view: { width: number }) => ({
  width: Math.min(760, view.width - 20),
  height: 4800,
});
const inOrder = (values: number[]) =>
  values.every((value, i) => i === 0 || value >= values[i - 1]);

describe("scan strip camera", () => {
  it("puts the point in focus where the shot says", () => {
    const shot = homeShot(2000, 760, views[0]);
    expect(project(shot, 0, 2000)).toEqual({ x: shot.x, y: shot.y });
  });

  it("keeps the home zoom however far down it is", () => {
    for (const view of views) {
      const { width } = stripFor(view);
      expect(homeShot(3000, width, view).scale).toBe(
        homeShot(0, width, view).scale,
      );
      expect(homeShot(0, width, view).scale).toBeGreaterThan(0.6);
    }
  });

  it("never zooms out too far to read on a short screen", () => {
    const view = { width: 844, height: 390 };
    expect(homeShot(0, 760, view).scale).toBe(0.72);
  });

  it("shows the corner the stamp lands on at the top stop", () => {
    for (const view of views) {
      const strip = stripFor(view);
      const shot = homeShot(reach(strip, view).top, strip.width, view);
      const corner = project(shot, strip.width / 2 - 50, 30);
      expect(corner.x).toBeGreaterThan(0);
      expect(corner.x).toBeLessThan(view.width);
      expect(corner.y).toBeGreaterThan(0);
      expect(corner.y).toBeLessThan(view.height);
    }
  });

  it("goes down with the laser, from the first stop to the last", () => {
    const strip = stripFor(views[0]);
    const keys = scanKeys(strip, views[0]);
    const { top, bottom } = reach(strip, views[0]);
    expect(inOrder(keys.map((key) => key.offset))).toBe(true);
    expect(keys[0].focus).toBe(top);
    expect(keys.at(-1)?.focus).toBe(bottom);
  });

  it("stops at each question for the red pen, top to bottom", () => {
    const strip = stripFor(views[0]);
    const centres = [100, 900, 2400, 4700];
    const plan = { slot: 450, draw: 280 };
    const keys = markKeys(centres, plan, 2000, strip, views[0]);
    expect(keys).toHaveLength(centres.length + 2);
    expect(inOrder(keys.map((key) => key.offset))).toBe(true);
    expect(inOrder(keys.map((key) => key.focus))).toBe(true);
  });

  it("writes every shot as the same list of functions", () => {
    const names = (text: string) => text.match(/[a-zA-Z]+(?=\()/g);
    const origin = { x: 640, y: 120 };
    expect(names(shotTransform(restShot(origin), origin))).toEqual(
      names(shotTransform(homeShot(900, 760, views[0]), origin)),
    );
  });

  it("sweeps a long strip for longer, within limits", () => {
    expect(sweepTime(200)).toBe(1600);
    expect(sweepTime(4500)).toBe(5000);
    expect(sweepTime(90000)).toBe(7000);
  });
});
