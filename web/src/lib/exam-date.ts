// The student's own exam date, kept in this browser (T-136). It is what they
// typed, never an official TU date.

export const EXAM_DATE_KEY = "cmat-exam-date";
export const EXAM_DATE_AT_KEY = "cmat-exam-date-at";

// The AD days the desk can also write in BS: the converter covers BS 2000 to
// 2090 and throws outside it, which would break the desk for good once saved.
export const EXAM_DATE_MIN = "1944-01-01";
export const EXAM_DATE_MAX = "2033-12-31";

export function usableExamDate(date: string | null): boolean {
  if (date === null || dayOf(date) === null) return false;
  return date >= EXAM_DATE_MIN && date <= EXAM_DATE_MAX;
}

// Which calendar the student typed it in last: the boxes open in that one.
export type Calendar = "bs" | "ad";

const CALENDAR_KEY = "cmat-calendar";

export function readCalendar(): Calendar {
  try {
    return localStorage.getItem(CALENDAR_KEY) === "ad" ? "ad" : "bs";
  } catch {
    return "bs";
  }
}

export function saveCalendar(calendar: Calendar) {
  try {
    localStorage.setItem(CALENDAR_KEY, calendar);
  } catch {
    // Storage is blocked: BS is offered first again.
  }
}

// Midnight (local time) of a "YYYY-MM-DD" day, or null when it is not a real one.
export function dayOf(date: string | null): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date ?? "");
  if (!match) return null;
  const [year, month, day] = match.slice(1).map(Number);
  const value = new Date(year, month - 1, day);
  return value.getMonth() === month - 1 && value.getDate() === day
    ? value.getTime()
    : null;
}

// Calendar days from today to that day: 0 on it, below 0 after it.
export function daysUntil(day: number, now: number): number {
  const today = new Date(now);
  const start = new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate(),
  ).getTime();
  return Math.round((day - start) / 86400000);
}

export function countdown(days: number): string {
  if (days > 1) return `${days} days to go`;
  if (days === 1) return "1 day to go";
  if (days === 0) return "Exam day. Good luck.";
  return "That day has passed";
}

const listeners = new Set<() => void>();

export function watchExamDate(notify: () => void) {
  listeners.add(notify);
  window.addEventListener("storage", notify);
  return () => {
    listeners.delete(notify);
    window.removeEventListener("storage", notify);
  };
}

export function readExamDate(): string | null {
  try {
    const value = localStorage.getItem(EXAM_DATE_KEY);
    return usableExamDate(value) ? value : null;
  } catch {
    return null;
  }
}

// null takes the date off again.
export function saveExamDate(date: string | null) {
  applyExamDate(date, Date.now());
}

// When the date was last changed, in milliseconds, or 0 when it was never
// stamped (a date saved before accounts). The account keeps the newer copy.
export function readExamDateAt(): number {
  try {
    const at = Number(localStorage.getItem(EXAM_DATE_AT_KEY));
    return Number.isFinite(at) && at > 0 ? at : 0;
  } catch {
    return 0;
  }
}

// The stored date and its moment, to see whether a write changed anything.
function storedExamDate(): string {
  try {
    return `${localStorage.getItem(EXAM_DATE_KEY)} ${localStorage.getItem(EXAM_DATE_AT_KEY)}`;
  } catch {
    return "";
  }
}

// Sets the date and the moment it was changed. The account sync calls this
// with the account's own moment; saveExamDate calls it with now.
export function applyExamDate(date: string | null, at: number) {
  const before = storedExamDate();
  try {
    if (date === null) localStorage.removeItem(EXAM_DATE_KEY);
    else localStorage.setItem(EXAM_DATE_KEY, date);
    localStorage.setItem(EXAM_DATE_AT_KEY, String(at));
  } catch {
    // Storage is blocked: the note stays empty.
  }
  // Nothing changed, nothing to tell: the account sync listens here, and a
  // browser that cannot store would make it pull the same date without end.
  if (storedExamDate() === before) return;
  listeners.forEach((notify) => notify());
}
