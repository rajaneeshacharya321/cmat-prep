// The strokes of a bubble filled by hand (T-126, D-039): a few quick graphite
// zig-zags that stay inside the circle, a little different for every seed. Pure
// and deterministic, so the same seed always draws the same bubble (a re-render
// never redraws it) and the tests can check it stays in the circle.

// The bubble is drawn in a 24 x 24 box with its centre at (12, 12).
export const BOX = 24;
const CENTRE = BOX / 2;
// Strokes stay inside this radius (the bubble's own radius is 12, less the
// outline), so the graphite never leaves the circle.
export const FILL_RADIUS = 9.2;

// A small, well-spread seeded generator (mulberry32): the same seed, the same
// numbers.
function random(seed: number): () => number {
  let a = (Math.trunc(seed) ^ 0x9e3779b9) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type Point = { x: number; y: number };

// The turning points of one scribble: 7 to 10 quick back-and-forth strokes
// across the circle at a random slant, each end a little off the last row.
export function scribblePoints(seed: number): Point[] {
  const next = random(seed);
  const strokes = 7 + Math.floor(next() * 4); // 7..10
  const slant = (next() - 0.5) * (Math.PI / 2.2); // about -41..+41 degrees
  const cos = Math.cos(slant);
  const sin = Math.sin(slant);
  const points: Point[] = [];
  for (let k = 0; k < strokes; k++) {
    // Rows run from one side of the circle to the other, evenly with a wobble.
    const across = -1 + (2 * (k + 0.5)) / strokes + (next() - 0.5) * 0.18;
    const row = Math.max(-0.98, Math.min(0.98, across));
    // How far the row reaches along the circle at that height, a little short
    // or long each time.
    const reach = Math.sqrt(1 - row * row) * (0.82 + next() * 0.18);
    const from = k % 2 === 0 ? -reach : reach;
    const to = -from;
    for (const along of [from, to]) {
      const x = along * FILL_RADIUS;
      const y = row * FILL_RADIUS;
      points.push({
        x: CENTRE + x * cos - y * sin,
        y: CENTRE + x * sin + y * cos,
      });
    }
  }
  return points;
}

const r = (n: number) => Math.round(n * 100) / 100;

// The SVG path of the scribble for this seed.
export function scribblePath(seed: number): string {
  return scribblePoints(seed)
    .map((p, i) => `${i === 0 ? "M" : "L"}${r(p.x)} ${r(p.y)}`)
    .join(" ");
}

// The seed of the next fill: never the same twice in a row for one bubble, so
// picking an answer again draws a new scribble. A counter keeps it simple.
export function nextSeed(last: number): number {
  return (Math.trunc(last) + 1) >>> 0;
}
