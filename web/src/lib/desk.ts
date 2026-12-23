// What a guest has done, saved in this browser until accounts exist (D-038),
// and what the desk (D-037, D-041) makes of it: the sheets, the day's goal, the
// week, the streak and the weak spots.

// How one category went on a sheet: the right answers out of the questions asked.
export type Part = { category: string; right: number; total: number };

export type Sheet = {
  at: number;
  score: number;
  total: number;
  weakest: string | null;
  // Added in T-130: sheets saved before that do not have these two.
  answered?: number;
  parts?: Part[];
  // What it was; a sheet without a name is the sample test (T-137).
  name?: string;
};

export const SHEETS_KEY = "cmat-sheets";
// A day's goal in questions. A stand-in until the real question bank (D-042).
export const DAILY_GOAL = 10;
// Bubbles in one weak-spot row.
export const SPOT_BUBBLES = 5;
// The week and the streak are counted from the sheets, so keep plenty.
export const SHEET_KEEP = 100;
// Fired on this page whenever the saved sheets change, so the desk and the
// account sync can follow without a reload. Other tabs send "storage" instead.
export const SHEETS_EVENT = "cmat:sheets";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

const isFiniteNumber = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);

const isTime = (value: unknown): value is number =>
  typeof value === "number" && !Number.isNaN(new Date(value).getTime());

function readPart(value: unknown): Part | null {
  if (!isRecord(value)) return null;
  const { category, right, total } = value;
  if (
    typeof category !== "string" ||
    typeof right !== "number" ||
    typeof total !== "number"
  ) {
    return null;
  }
  return { category, right, total };
}

function readSheet(value: unknown): Sheet | null {
  if (!isRecord(value)) return null;
  const { at, score, total, weakest, answered, parts, name } = value;
  // JSON reads 1e999 as Infinity, and a time past what a Date holds has no day.
  if (!isTime(at) || !isFiniteNumber(score) || !isFiniteNumber(total)) {
    return null;
  }
  const sheet: Sheet = {
    at,
    score,
    total,
    weakest: typeof weakest === "string" ? weakest : null,
  };
  if (isFiniteNumber(answered)) sheet.answered = answered;
  if (typeof name === "string") sheet.name = name;
  if (Array.isArray(parts)) {
    const read = parts
      .map(readPart)
      .filter((part): part is Part => part !== null);
    if (read.length === parts.length) sheet.parts = read;
  }
  return sheet;
}

// A broken store, or a record that is not a sheet, is left out instead of
// breaking the desk.
export function parseSheets(raw: string | null): Sheet[] {
  try {
    const list: unknown = JSON.parse(raw ?? "[]");
    if (!Array.isArray(list)) return [];
    return list
      .map(readSheet)
      .filter((sheet): sheet is Sheet => sheet !== null);
  } catch {
    return [];
  }
}

// The sheets as they are stored, for a store snapshot.
export function readSheetsRaw(): string {
  try {
    return localStorage.getItem(SHEETS_KEY) ?? "[]";
  } catch {
    return "[]";
  }
}

// Calls `onChange` when the saved sheets change, here or in another tab.
export function watchSheets(onChange: () => void): () => void {
  window.addEventListener(SHEETS_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(SHEETS_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

// Replaces the saved sheets. True when they were kept.
export function writeSheets(sheets: readonly Sheet[]): boolean {
  try {
    localStorage.setItem(
      SHEETS_KEY,
      JSON.stringify(sheets.slice(0, SHEET_KEEP)),
    );
    window.dispatchEvent(new Event(SHEETS_EVENT));
    return true;
  } catch {
    // Storage is blocked: the sheets are not kept.
    return false;
  }
}

// True when the sheet was kept.
export function saveSheet(sheet: Sheet): boolean {
  try {
    const sheets = parseSheets(localStorage.getItem(SHEETS_KEY));
    return writeSheets([sheet, ...sheets]);
  } catch {
    return false;
  }
}

// The category with the most wrong or blank answers, or null when all are right.
export function weakestCategory(
  items: readonly { category: string; answer: number }[],
  answers: readonly (number | null)[],
): string | null {
  const missed = new Map<string, number>();
  items.forEach((item, i) => {
    if (answers[i] !== item.answer)
      missed.set(item.category, (missed.get(item.category) ?? 0) + 1);
  });
  return Array.from(missed).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

// How each category went, in the order the categories first appear.
export function categoryResults(
  items: readonly { category: string; answer: number }[],
  answers: readonly (number | null)[],
): Part[] {
  const parts = new Map<string, Part>();
  items.forEach((item, i) => {
    const part = parts.get(item.category) ?? {
      category: item.category,
      right: 0,
      total: 0,
    };
    part.total += 1;
    if (answers[i] === item.answer) part.right += 1;
    parts.set(item.category, part);
  });
  return Array.from(parts.values());
}

// Midnight (local time) of the day that holds `ms`, moved by whole days.
function dayStart(ms: number, offset = 0): number {
  const date = new Date(ms);
  return new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate() + offset,
  ).getTime();
}

function practisedDays(sheets: readonly Sheet[]): Set<number> {
  return new Set(sheets.map((sheet) => dayStart(sheet.at)));
}

// "Today", "Yesterday", "3 days ago", then the date.
export function dayLabel(at: number, now: number): string {
  const ago = Math.round((dayStart(now) - dayStart(at)) / 86400000);
  if (ago <= 0) return "Today";
  if (ago === 1) return "Yesterday";
  if (ago < 7) return `${ago} days ago`;
  return new Date(at).toLocaleDateString();
}

// Questions answered today. Sheets saved before T-130 did not count the
// answered ones, so all their questions count.
export function todayCount(sheets: readonly Sheet[], now: number): number {
  const today = dayStart(now);
  return sheets
    .filter((sheet) => dayStart(sheet.at) === today)
    .reduce((sum, sheet) => sum + (sheet.answered ?? sheet.total), 0);
}

export function todayLine(count: number, goal = DAILY_GOAL): string {
  if (count >= goal) return `${count} questions today. Goal done.`;
  if (count === 0) {
    return `0 of ${goal} questions. Submit a sheet to fill the first bubbles.`;
  }
  const left = goal - count;
  return `${count} of ${goal} questions. ${left} ${left === 1 ? "bubble" : "bubbles"} to go.`;
}

const DAY_NAMES = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
] as const;

export type Day = {
  name: string;
  letter: string;
  practised: boolean;
  today: boolean;
};

// The week the day belongs to, Monday first (D-042): a day is filled when a
// sheet was submitted on it.
export function weekDays(sheets: readonly Sheet[], now: number): Day[] {
  const practised = practisedDays(sheets);
  const today = dayStart(now);
  const monday = dayStart(now, -((new Date(now).getDay() + 6) % 7));
  return DAY_NAMES.map((name, i) => {
    const date = dayStart(monday, i);
    return {
      name,
      letter: name.slice(0, 1),
      practised: practised.has(date),
      today: date === today,
    };
  });
}

export type Streak = { days: number; today: boolean };

// Days in a row with a sheet, counted back from today. A day that has not been
// practised yet does not break it: the streak then ends yesterday.
export function streak(sheets: readonly Sheet[], now: number): Streak {
  const practised = practisedDays(sheets);
  const today = practised.has(dayStart(now));
  let cursor = dayStart(now, today ? 0 : -1);
  let days = 0;
  while (practised.has(cursor)) {
    days += 1;
    cursor = dayStart(cursor, -1);
  }
  return { days, today };
}

export function streakLine(run: Streak): string {
  if (run.days === 0) return "No streak yet. One sheet today starts it.";
  if (run.today) {
    return run.days === 1
      ? "First day done. Come back tomorrow."
      : `${run.days} days in a row.`;
  }
  return `${run.days} ${run.days === 1 ? "day" : "days"} in a row. Today makes ${run.days + 1}.`;
}

function possible({ right, total }: Part): boolean {
  return (
    Number.isInteger(right) &&
    Number.isInteger(total) &&
    right >= 0 &&
    right <= total
  );
}

// The categories of your latest sheets that have results, weakest first. The
// list is newest first, so the latest are at the front.
export function weakSpots(sheets: readonly Sheet[], last = 5): Part[] {
  const tally = new Map<string, Part>();
  for (const sheet of sheets.filter((item) => item.parts).slice(0, last)) {
    for (const part of sheet.parts ?? []) {
      // An edited browser store can hold counts no sheet can have.
      if (!possible(part)) continue;
      const spot = tally.get(part.category) ?? {
        category: part.category,
        right: 0,
        total: 0,
      };
      spot.right += part.right;
      spot.total += part.total;
      tally.set(part.category, spot);
    }
  }
  return Array.from(tally.values())
    .filter((spot) => spot.total > 0)
    .sort((a, b) => a.right / a.total - b.right / b.total || b.total - a.total);
}

// How many of the row's bubbles are filled.
export function spotFill(spot: Part): number {
  return Math.round((spot.right / spot.total) * SPOT_BUBBLES);
}

// What a returning visitor has waiting on the desk, or null for a new one
// (D-037): an unfinished test first, then the sheets, then the exam date.
export function welcomeLine(
  sheets: number,
  attempt: { answered: number; total: number } | null,
  daysLeft: number | null,
): string | null {
  if (attempt) {
    return `Your sample test is waiting: ${attempt.answered} of ${attempt.total} answered.`;
  }
  if (sheets > 0) {
    return `${sheets} ${sheets === 1 ? "sheet is" : "sheets are"} on your desk.`;
  }
  if (daysLeft === null) return null;
  return daysLeft > 0
    ? `${daysLeft} ${daysLeft === 1 ? "day" : "days"} to your exam date.`
    : "Your desk is waiting.";
}
