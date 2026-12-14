// How the paper plane flies, and how its note is crumpled and thrown away.
// Plain maths with no browser calls, so it can be tested.

export type Point = { x: number; y: number };
export type Pointer = Point & { vx: number; vy: number };
export type View = { width: number; height: number };

export type Flight = Point & {
  vx: number; // px per second
  vy: number;
  dir: 1 | -1; // the way it wants to go
  age: number; // seconds in the air
  spin: number; // degrees of loop-the-loop still to turn
  interest: number; // seconds it is still willing to follow the pointer
  patience: number; // seconds it will still wait under a resting pointer
};

const CRUISE = 170;
const OFF = 140; // how far past an edge before it has left
const GUST_RANGE = 150;
const GUST_SPEED = 700; // a slower pointer does not disturb it
const HOVER_RANGE = 52;
const CURIOUS_RANGE = 260;
const CURIOUS_SPEED = 260;
const PATIENCE = 4;

export function launch(
  view: View,
  dir: 1 | -1,
  random: () => number = Math.random,
): Flight {
  return {
    x: dir === 1 ? -OFF + 20 : view.width + OFF - 20,
    y: view.height * (0.18 + random() * 0.4),
    vx: dir * CRUISE,
    vy: 0,
    dir,
    age: 0,
    spin: 0,
    interest: 3,
    patience: PATIENCE,
  };
}

export function gone(plane: Flight, view: View): boolean {
  return plane.x < -OFF || plane.x > view.width + OFF;
}

export function hovering(plane: Point, pointer: Point | null): boolean {
  if (!pointer) return false;
  return Math.hypot(pointer.x - plane.x, pointer.y - plane.y) < HOVER_RANGE;
}

// One frame. Three things the pointer can do: rest on the plane (it waits to be
// caught), rush past it (a breeze that tumbles it), or drift nearby (it gets
// curious and comes to look).
export function fly(
  plane: Flight,
  dt: number,
  view: View,
  pointer: Pointer | null,
): Flight {
  const next = { ...plane, age: plane.age + dt };
  const near = hovering(plane, pointer);
  const hover = near && next.patience > 0;
  const ease = (from: number, to: number, rate: number) =>
    from + (to - from) * Math.min(1, dt * rate);

  if (!near) next.patience = PATIENCE;
  if (hover) {
    // A pointer left lying there does not keep it: it flies on.
    next.patience -= dt;
    if (next.patience <= 0) next.interest = 0;
    next.vx = ease(next.vx, 0, 10);
    next.vy = ease(next.vy, Math.sin(next.age * 6) * 16, 10);
  } else {
    next.vx = ease(next.vx, next.dir * CRUISE, 1.4);
    next.vy = ease(next.vy, Math.sin(next.age * 1.7) * 75, 1.6);
  }

  if (pointer && !hover) {
    const dx = pointer.x - next.x;
    const dy = pointer.y - next.y;
    const far = Math.hypot(dx, dy);
    const speed = Math.hypot(pointer.vx, pointer.vy);
    if (far < GUST_RANGE && speed > GUST_SPEED) {
      const force =
        (1 - far / GUST_RANGE) * (Math.min(speed, 2500) / 2500) * 5200 * dt;
      next.vx += (pointer.vx / speed) * force;
      next.vy += (pointer.vy / speed) * force;
      if (next.spin === 0) next.spin = 360;
    } else if (
      far < CURIOUS_RANGE &&
      speed < CURIOUS_SPEED &&
      next.interest > 0
    ) {
      next.vx += dx * 3 * dt;
      next.vy += dy * 3 * dt;
      next.interest -= dt;
    }
  }

  // Stay on the screen top and bottom.
  if (next.y < 60) next.vy += (60 - next.y) * 6 * dt;
  if (next.y > view.height - 90)
    next.vy -= (next.y - view.height + 90) * 6 * dt;

  next.x += next.vx * dt;
  next.y += next.vy * dt;
  next.spin = Math.max(0, next.spin - 520 * dt);
  return next;
}

// How crumpled a note is after being dragged this far sideways: 0 to 1.
export function crumpleAmount(dx: number): number {
  return Math.min(1, Math.abs(dx) / 150);
}

// Let go far enough to one side, fling it, or push it against an edge.
export function shouldThrow(
  drag: { dx: number; vx: number; x: number },
  width: number,
): boolean {
  const { dx, vx, x } = drag;
  if (Math.abs(dx) < 30) return false;
  const flung = Math.abs(vx) > 600 && Math.sign(vx) === Math.sign(dx);
  const atEdge = dx < 0 ? x < 48 : x > width - 48;
  return Math.abs(dx) > 130 || flung || atEdge;
}

// Twelve points round a square, and how far in each one ends up.
const RIM = [
  [0, 0],
  [33, 0],
  [66, 0],
  [100, 0],
  [100, 33],
  [100, 66],
  [100, 100],
  [66, 100],
  [33, 100],
  [0, 100],
  [0, 66],
  [0, 33],
] as const;
const PULL = [
  0.6, 0.86, 0.64, 0.52, 0.9, 0.62, 0.54, 0.84, 0.6, 0.5, 0.88, 0.62,
];

// A clip-path that goes from the flat sheet (0) to a jagged ball (1).
export function crumpleShape(amount: number): string {
  const points = RIM.map(([x, y], i) => {
    const at = (value: number) =>
      (value + ((value - 50) * PULL[i] + 50 - value) * amount).toFixed(1);
    return `${at(x)}% ${at(y)}%`;
  });
  return `polygon(${points.join(", ")})`;
}

export type TossFrame = Point & { turn: number; offset: number };

// The paper ball's arc from the hand into the bin.
export function tossArc(from: Point, to: Point, steps = 24): TossFrame[] {
  const side = Math.sign(to.x - from.x) || 1;
  const lift = 170;
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps;
    return {
      x: from.x + (to.x - from.x) * t,
      y: from.y + (to.y - from.y) * t - lift * 4 * t * (1 - t),
      turn: side * 720 * t,
      offset: t,
    };
  });
}
