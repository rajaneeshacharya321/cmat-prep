// Timing, camera and pen path for the scan-and-mark show on the home page
// (T-027, D-023), plus the random line on each new sheet.

export const TIMING = {
  lift: 550, // the camera drops to a low side view
  scan: 1600, // the laser runs from the top to the bottom
  slot: 450, // per question: the pen travels, then draws
  draw: 280, // drawing one tick or cross
  stamp: 700, // the score lands
} as const;

// How fast the red pen works on one sheet: the time for each mark and the time
// to draw it. A short sheet keeps the base pace; a long one speeds up so that
// marking stays under MARK_BUDGET (D-033).
export type Plan = { slot: number; draw: number };

export const MARK_BUDGET = 5000;

const BASE_PLAN: Plan = { slot: TIMING.slot, draw: TIMING.draw };

export function markPlan(count: number): Plan {
  if (count * TIMING.slot <= MARK_BUDGET) return BASE_PLAN;
  const slot = Math.max(8, Math.floor(MARK_BUDGET / count));
  return { slot, draw: Math.max(4, Math.floor(slot * 0.6)) };
}

// How long the laser takes to cross a sheet that is this many rows tall. A tall
// sheet gets a little longer, so the pen can follow the light.
export function scanTime(rows: number): number {
  return Math.min(2800, TIMING.scan + Math.max(0, rows - 8) * 40);
}

// When the pen starts drawing mark number "index".
export function drawDelay(index: number, plan: Plan = BASE_PLAN): number {
  return index * plan.slot + (plan.slot - plan.draw);
}

// The whole test-page show (join, camera lift, laser, red pen, stamp) must end
// inside this time, however many rows the sheet has (D-033, T-119: a 100 row
// sheet in under 10 s). Short sheets keep their base pace; only a show that
// would run over gets a shorter laser pass and a faster pen.
export const SHOW_BUDGET = 9500;
const MIN_SCAN = 1600;
// The pen's last stroke needs a moment to dry before the camera moves on.
const INK_TAIL = 200;

export type ShowPlan = { plan: Plan; scan: number };

// "fixed" is everything that does not shrink: waiting, joining, the lift, the
// two rewinds and the stamp. "wantedScan" is the laser time the sheet's height
// asks for. Returns the pen pace and the laser time that fit the budget.
export function showPlan(
  count: number,
  wantedScan: number,
  pen: boolean,
  fixed: number,
): ShowPlan {
  const avail = SHOW_BUDGET - fixed;
  const ink = pen && count > 0 ? count * TIMING.slot + INK_TAIL : INK_TAIL;
  if (wantedScan + ink <= avail) return { plan: BASE_PLAN, scan: wantedScan };
  const scan = Math.min(
    wantedScan,
    Math.max(MIN_SCAN, Math.round(avail * 0.4)),
  );
  if (!pen || count <= 0) return { plan: BASE_PLAN, scan };
  const slot = Math.max(8, Math.floor((avail - scan - INK_TAIL) / count));
  if (slot >= TIMING.slot) return { plan: BASE_PLAN, scan };
  return { plan: { slot, draw: Math.max(4, Math.floor(slot * 0.6)) }, scan };
}

export type Camera = { y: number; scale: number; rx: number; rz: number };

type Box = { top: number; width: number; height: number };

// A low view from one side, pulled back until the whole sheet is on screen.
// A narrow screen gets a gentler turn so the sheet stays readable.
export function cameraFor(
  sheet: Box,
  viewWidth: number,
  viewHeight: number,
): Camera {
  const narrow = viewWidth < 700;
  const rx = narrow ? 38 : 50;
  const rz = narrow ? -9 : -22;
  const turn = (Math.abs(rz) * Math.PI) / 180;
  const wide = sheet.width * Math.cos(turn) + sheet.height * Math.sin(turn);
  const tall = sheet.width * Math.sin(turn) + sheet.height * Math.cos(turn);
  const scale = Math.min(
    1,
    (0.8 * viewWidth) / wide,
    (0.8 * viewHeight) / (tall * Math.cos((rx * Math.PI) / 180)),
  );
  const y = viewHeight * 0.46 - (sheet.top + sheet.height / 2);
  return { y, scale, rx, rz };
}

export type Mark = { x: number; y: number; right: boolean };
export type PenFrame = { x: number; y: number; offset: number };

// Where the pen tip is over time. A mark's x and y are its top left corner;
// the points are in its 48 x 48 drawing, which is shown size px wide.
export function penFrames(
  marks: readonly Mark[],
  away: number,
  plan: Plan = BASE_PLAN,
  size = 44,
): { frames: PenFrame[]; duration: number } {
  const duration = marks.length * plan.slot + 200;
  const frames: PenFrame[] = [{ x: away, y: marks[0]?.y ?? 0, offset: 0 }];
  marks.forEach((mark, i) => {
    const at = (ms: number, x: number, y: number) =>
      frames.push({
        x: mark.x + (x * size) / 48,
        y: mark.y + (y * size) / 48,
        offset: (drawDelay(i, plan) + ms) / duration,
      });
    if (mark.right) {
      at(0, 6, 26);
      at(plan.draw * 0.31, 18, 38);
      at(plan.draw, 42, 8);
    } else {
      at(0, 8, 8);
      at(plan.draw / 2, 40, 40);
      at(plan.draw / 2 + 1, 40, 8);
      at(plan.draw, 8, 40);
    }
  });
  frames.push({ x: away, y: marks.at(-1)?.y ?? 0, offset: 1 });
  return { frames, duration };
}

// Jokes and study habits only: no claims about the real exam.
export const splashLines: readonly string[] = [
  "Now with extra red ink!",
  "Chiya first, then quant!",
  "The bubble won't fill itself.",
  "Tip: underline the word NOT.",
  "Tip: cross out the wrong ones first.",
  "Tip: read what is asked before the story.",
  "Tip: in percentages, find the 100% first.",
  "Stuck? Breathe, move on, come back.",
  "One sheet a day beats one panic night.",
  "Red ink is only feedback!",
  "Future manager at work.",
  "Sharpen the pencil, not the nerves.",
  "Think first, guess last.",
  "No pencils were harmed.",
];

// A random line other than the one showing now.
export function nextSplash(
  previous: number | null,
  random: () => number = Math.random,
): number {
  const count = splashLines.length;
  const pick = Math.min(count - 1, Math.floor(random() * count));
  return pick === previous ? (pick + 1) % count : pick;
}
