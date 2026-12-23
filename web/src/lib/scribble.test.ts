import { describe, expect, it } from "vitest";

import {
  BOX,
  FILL_RADIUS,
  nextSeed,
  scribblePath,
  scribblePoints,
} from "./scribble";

const seeds = Array.from({ length: 200 }, (_, i) => i);

describe("scribblePoints", () => {
  it("stays inside the circle for every seed", () => {
    for (const seed of seeds) {
      for (const p of scribblePoints(seed)) {
        const distance = Math.hypot(p.x - BOX / 2, p.y - BOX / 2);
        expect(distance).toBeLessThanOrEqual(FILL_RADIUS + 0.01);
      }
    }
  });

  it("makes 7 to 10 strokes, two points each", () => {
    for (const seed of seeds) {
      const count = scribblePoints(seed).length;
      expect(count % 2).toBe(0);
      expect(count / 2).toBeGreaterThanOrEqual(7);
      expect(count / 2).toBeLessThanOrEqual(10);
    }
  });

  it("is the same for the same seed, so a re-render never redraws it", () => {
    expect(scribblePath(42)).toBe(scribblePath(42));
  });

  it("is different for different seeds", () => {
    const paths = new Set(seeds.map((seed) => scribblePath(seed)));
    expect(paths.size).toBe(seeds.length);
  });

  it("covers the circle: the strokes reach most of its height", () => {
    for (const seed of seeds) {
      const along = scribblePoints(seed).map((p) =>
        Math.hypot(p.x - BOX / 2, p.y - BOX / 2),
      );
      expect(Math.max(...along)).toBeGreaterThan(FILL_RADIUS * 0.5);
    }
  });
});

describe("scribblePath", () => {
  it("is a plain move-and-line path with finite numbers", () => {
    const path = scribblePath(7);
    expect(path).toMatch(/^M-?[\d.]+ -?[\d.]+( L-?[\d.]+ -?[\d.]+)+$/);
    expect(path).not.toMatch(/NaN|Infinity/);
  });
});

describe("nextSeed", () => {
  it("never repeats the last one", () => {
    let seed = 0;
    const seen = new Set<number>();
    for (let i = 0; i < 50; i++) {
      const after = nextSeed(seed);
      expect(after).not.toBe(seed);
      seen.add(after);
      seed = after;
    }
    expect(seen.size).toBe(50);
  });
});
