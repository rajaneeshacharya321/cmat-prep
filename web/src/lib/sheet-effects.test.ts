import { describe, expect, it } from "vitest";

import {
  cameraFor,
  drawDelay,
  nextSplash,
  penFrames,
  splashLines,
  TIMING,
} from "./sheet-effects";

describe("the camera", () => {
  it("pulls back until the sheet fits, on a desktop and on a phone", () => {
    for (const [width, height] of [
      [1440, 730],
      [390, 760],
    ]) {
      const sheet = {
        top: -400,
        width: Math.min(760, width - 24),
        height: 900,
      };
      const camera = cameraFor(sheet, width, height);
      const lean = Math.cos((camera.rx * Math.PI) / 180);
      expect(camera.scale).toBeGreaterThan(0);
      expect(camera.scale).toBeLessThanOrEqual(1);
      expect(900 * camera.scale * lean).toBeLessThan(height);
    }
  });

  it("brings the middle of the sheet near the middle of the screen", () => {
    const sheet = { top: -400, width: 760, height: 900 };
    const camera = cameraFor(sheet, 1440, 1000);
    expect(-400 + 450 + camera.y).toBeCloseTo(460);
  });
});

describe("the red pen", () => {
  it("moves forward in time and finishes after the last mark", () => {
    const marks = [
      { x: 600, y: 200, right: true },
      { x: 600, y: 320, right: false },
    ];
    const { frames, duration } = penFrames(marks, 800);
    const offsets = frames.map((frame) => frame.offset);
    expect(offsets).toEqual([...offsets].sort((a, b) => a - b));
    expect(offsets[0]).toBe(0);
    expect(offsets.at(-1)).toBe(1);
    expect(duration).toBeGreaterThan(drawDelay(1) + TIMING.draw);
  });
});

describe("the random line", () => {
  it("never shows the same line twice in a row", () => {
    const last = splashLines.length - 1;
    expect(nextSplash(0, () => 0)).not.toBe(0);
    expect(nextSplash(last, () => 0.999)).not.toBe(last);
  });

  it("keeps every line short enough for a phone", () => {
    for (const line of splashLines) {
      expect(line.length).toBeLessThanOrEqual(46);
    }
  });
});
