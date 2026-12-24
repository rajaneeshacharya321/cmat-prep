// Progress trend v1 (T-071, part): how each category moved between the latest
// sheets and the ones before them, and the share of right answers by week.
// It reports "not enough data" instead of a trend drawn from a few questions.
import type { Part, Sheet } from "./desk";

// Sheets with category results in each of the two windows that are compared.
export const TREND_WINDOW = 3;
// A category needs this many questions in both windows to get a direction.
export const TREND_MIN_QUESTIONS = 5;
// A change smaller than this many percentage points counts as flat (a guess).
export const TREND_FLAT_POINTS = 10;
// A week needs this many questions before its share is shown.
export const WEEK_MIN_QUESTIONS = 10;

export type Trend =
  | { category: string; direction: "thin" }
  | { category: string; direction: "up" | "down" | "flat"; change: number };

export type Week = {
  start: number;
  right: number;
  total: number;
  percent: number | null;
};

function usable(right: number, total: number): boolean {
  return (
    Number.isInteger(right) &&
    Number.isInteger(total) &&
    total > 0 &&
    right >= 0 &&
    right <= total
  );
}

function tally(sheets: readonly Sheet[]): Map<string, Part> {
  const sums = new Map<string, Part>();
  for (const sheet of sheets) {
    for (const { category, right, total } of sheet.parts ?? []) {
      if (!usable(right, total)) continue;
      const sum = sums.get(category) ?? { category, right: 0, total: 0 };
      sum.right += right;
      sum.total += total;
      sums.set(category, sum);
    }
  }
  return sums;
}

// One entry per category in the latest window, biggest drop first, then the
// categories without enough data.
export function categoryTrends(sheets: readonly Sheet[]): Trend[] {
  const withParts = sheets
    .filter((sheet) => sheet.parts && sheet.parts.length > 0)
    .sort((a, b) => b.at - a.at);
  const latest = tally(withParts.slice(0, TREND_WINDOW));
  const earlier = tally(withParts.slice(TREND_WINDOW, TREND_WINDOW * 2));
  const trends = Array.from(latest.values(), (now): Trend => {
    const before = earlier.get(now.category);
    if (
      !before ||
      now.total < TREND_MIN_QUESTIONS ||
      before.total < TREND_MIN_QUESTIONS
    ) {
      return { category: now.category, direction: "thin" };
    }
    const change = Math.round(
      (now.right / now.total - before.right / before.total) * 100,
    );
    const direction =
      Math.abs(change) < TREND_FLAT_POINTS
        ? "flat"
        : change > 0
          ? "up"
          : "down";
    return { category: now.category, direction, change };
  });
  const rank = (trend: Trend) =>
    trend.direction === "thin" ? Number.POSITIVE_INFINITY : trend.change;
  return trends.sort((a, b) => {
    const x = rank(a);
    const y = rank(b);
    return x === y ? a.category.localeCompare(b.category) : x < y ? -1 : 1;
  });
}

// Midnight (local time) of the Monday of the week that holds `ms`.
function weekStart(ms: number, weeksBack = 0): number {
  const date = new Date(ms);
  const sinceMonday = (date.getDay() + 6) % 7;
  return new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate() - sinceMonday - weeksBack * 7,
  ).getTime();
}

// The last `count` weeks, oldest first, ending with the week that holds `now`.
export function weekShares(
  sheets: readonly Sheet[],
  now: number,
  count = 4,
): Week[] {
  return Array.from({ length: count }, (_, i) => {
    const start = weekStart(now, count - 1 - i);
    let right = 0;
    let total = 0;
    for (const sheet of sheets) {
      if (weekStart(sheet.at) !== start) continue;
      if (!usable(sheet.score, sheet.total)) continue;
      right += sheet.score;
      total += sheet.total;
    }
    const percent =
      total >= WEEK_MIN_QUESTIONS ? Math.round((right / total) * 100) : null;
    return { start, right, total, percent };
  });
}

// What to add after a section's score, or null when there is too little to say.
export function trendWords(trend: Trend | undefined): string | null {
  if (!trend || trend.direction === "thin") return null;
  if (trend.direction === "flat") return "about the same as before";
  return `${trend.direction} ${Math.abs(trend.change)} points`;
}
