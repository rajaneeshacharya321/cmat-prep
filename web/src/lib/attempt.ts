// An unfinished test attempt, saved in this browser so the desk can offer to
// carry on with it (T-135). One at a time: a new attempt replaces the old one.

export type Attempt = {
  // Which paper it was (paperId).
  paper: string;
  // Seconds left. The clock only runs while the test is open (D-043).
  left: number;
  index: number;
  exam: boolean;
  answers: (number | null)[];
  flags: boolean[];
  seen: boolean[];
};

export const ATTEMPT_KEY = "cmat-attempt";

// A short fingerprint of the questions: if they change, an old attempt is dropped.
export function paperId(prompts: readonly string[]): string {
  let hash = 5381;
  for (const char of prompts.join("\n")) {
    hash = (hash * 33 + char.charCodeAt(0)) >>> 0;
  }
  return hash.toString(36);
}

const isAnswer = (item: unknown): item is number | null =>
  item === null || item === 0 || item === 1 || item === 2 || item === 3;
const isMark = (item: unknown): item is boolean => typeof item === "boolean";

function list<T>(
  value: unknown,
  size: number,
  ok: (item: unknown) => item is T,
): T[] | null {
  return Array.isArray(value) && value.length === size && value.every(ok)
    ? (value as T[])
    : null;
}

// The saved attempt at this paper, or null when there is none or it cannot be
// used: a broken store, another paper, or a clock that has run out.
export function parseAttempt(
  raw: string | null,
  paper: string,
  size: number,
): Attempt | null {
  try {
    const value: unknown = JSON.parse(raw ?? "null");
    if (typeof value !== "object" || value === null) return null;
    const record = value as Record<string, unknown>;
    const { left, index, exam } = record;
    const answers = list(record.answers, size, isAnswer);
    const flags = list(record.flags, size, isMark);
    const seen = list(record.seen, size, isMark);
    if (record.paper !== paper || !answers || !flags || !seen) return null;
    // JSON reads 1e999 as Infinity, a clock that would never run out.
    if (typeof left !== "number" || !Number.isFinite(left) || left <= 0)
      return null;
    if (typeof exam !== "boolean") return null;
    if (typeof index !== "number" || !Number.isInteger(index)) return null;
    if (index < 0 || index >= size) return null;
    return { paper, left, index, exam, answers, flags, seen };
  } catch {
    return null;
  }
}

export function readAttemptRaw(): string | null {
  try {
    return localStorage.getItem(ATTEMPT_KEY);
  } catch {
    return null;
  }
}

export function saveAttempt(attempt: Attempt) {
  try {
    localStorage.setItem(ATTEMPT_KEY, JSON.stringify(attempt));
  } catch {
    // Storage is blocked: there will be nothing to carry on with.
  }
}

export function clearAttempt() {
  try {
    localStorage.removeItem(ATTEMPT_KEY);
  } catch {
    // Storage is blocked: nothing was saved either.
  }
}
