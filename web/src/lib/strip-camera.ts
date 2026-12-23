// The camera of the scan show on the test page (T-143 P5e). It keeps the home
// sheet's angles and zoom, so the print stays readable, and slides down the long
// strip: with the laser first, then with the red pen, question by question.
import { cameraFor, drawDelay, type Plan } from "./sheet-effects";

export type Size = { width: number; height: number };
export type Point = { x: number; y: number };

export type Shot = {
  // where the point in focus lands on the screen
  x: number;
  y: number;
  // the point of the strip in focus: how far down from the top of its middle
  focus: number;
  rx: number;
  rz: number;
  scale: number;
};

// A stop of the camera: when (0 to 1) and which point of the strip.
export type Key = { offset: number; focus: number };

export const PERSPECTIVE = 1800;
// The home sheet is about this much taller than it is wide.
const SHEET_RATIO = 1.45;
// How fast the laser goes down the strip, in strip pixels a second.
const SWEEP_SPEED = 900;

const clamp = (value: number, low: number, high: number) =>
  Math.min(high, Math.max(low, value));

// The CSS transform of a shot, for a strip whose transform-origin is its top
// middle, sitting at "origin" on screen when flat. Every shot is the same list
// of functions, so the browser can glide from one to the next.
export function shotTransform(shot: Shot, origin: Point): string {
  return `translate(${shot.x - origin.x}px, ${shot.y - origin.y}px) perspective(${PERSPECTIVE}px) rotateX(${shot.rx}deg) rotateZ(${shot.rz}deg) scale(${shot.scale}) translate(0px, ${-shot.focus}px)`;
}

// Where a point of the strip (x from its middle, y from its top) is on screen.
export function project(shot: Shot, x: number, y: number): Point {
  const turn = (shot.rz * Math.PI) / 180;
  const lean = (shot.rx * Math.PI) / 180;
  const dx = x * shot.scale;
  const dy = (y - shot.focus) * shot.scale;
  const across = dx * Math.cos(turn) - dy * Math.sin(turn);
  const down = dx * Math.sin(turn) + dy * Math.cos(turn);
  const near = PERSPECTIVE / (PERSPECTIVE - down * Math.sin(lean));
  return {
    x: shot.x + across * near,
    y: shot.y + down * Math.cos(lean) * near,
  };
}

// The strip as it lies on the page, before the camera moves.
export function restShot(origin: Point): Shot {
  return { ...origin, focus: 0, rx: 0, rz: 0, scale: 1 };
}

// Below this zoom the print on a short or narrow screen is too small to read
// (T-169), so the sheet no longer has to fit the screen.
const MIN_SCALE = 0.72;

// The home page's view of one sheet, with "focus" in the middle of the screen.
export function homeShot(focus: number, width: number, view: Size): Shot {
  const home = cameraFor(
    { top: 0, width, height: width * SHEET_RATIO },
    view.width,
    view.height,
  );
  return {
    x: view.width / 2,
    y: view.height * 0.52,
    focus,
    rx: home.rx,
    rz: home.rz,
    scale: Math.max(home.scale, MIN_SCALE),
  };
}

// The first and last points worth focusing on: past them the screen would show
// the desk instead of the paper.
export function reach(strip: Size, view: Size) {
  const { scale } = homeShot(0, strip.width, view);
  const top = Math.min(strip.height / 2, (view.height * 0.4) / scale);
  return { top, bottom: strip.height - top };
}

export function sweepTime(height: number): number {
  return Math.round(clamp((height / SWEEP_SPEED) * 1000, 1600, 7000));
}

// The camera holds at the top until the laser gets there, travels with it, and
// holds again near the bottom.
export function scanKeys(strip: Size, view: Size): Key[] {
  const { top, bottom } = reach(strip, view);
  return [
    { offset: 0, focus: top },
    { offset: top / strip.height, focus: top },
    { offset: bottom / strip.height, focus: bottom },
    { offset: 1, focus: bottom },
  ];
}

// One stop for each question, at the moment the pen starts its mark.
export function markKeys(
  centres: readonly number[],
  plan: Plan,
  duration: number,
  strip: Size,
  view: Size,
): Key[] {
  const { top, bottom } = reach(strip, view);
  const stops = centres.map((y, i) => ({
    offset: Math.min(1, drawDelay(i, plan) / duration),
    focus: clamp(y, top, bottom),
  }));
  return [
    { offset: 0, focus: stops[0]?.focus ?? top },
    ...stops,
    { offset: 1, focus: stops.at(-1)?.focus ?? top },
  ];
}
