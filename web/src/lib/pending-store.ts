// Answers not yet on the server, kept in the browser per attempt (t223, T-051),
// so closing the tab without a network does not lose them. No validation
// library here: it is too heavy for a first load (T-171).

import type { AnswerChange } from "./attempt-run";
import { MAX_QUESTION_SECONDS } from "./question-time";

export type KeyStore = Pick<Storage, "getItem" | "setItem" | "removeItem">;

const keyOf = (attempt: string) => `cmat-unsent:${attempt}`;

const whole = (value: unknown, max: number): value is number =>
  Number.isSafeInteger(value) &&
  (value as number) >= 0 &&
  (value as number) <= max;

const typedNumber = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && Math.abs(value) < 1e15;

function isChange(raw: unknown): raw is AnswerChange {
  if (typeof raw !== "object" || raw === null) return false;
  const c = raw as Record<string, unknown>;
  return (
    whole(c.position, 9999) &&
    whole(c.seq, Number.MAX_SAFE_INTEGER) &&
    typeof c.flagged === "boolean" &&
    (c.chosen === null || whole(c.chosen, 3)) &&
    (c.number === undefined || c.number === null || typedNumber(c.number)) &&
    (c.secondsSpent === undefined ||
      whole(c.secondsSpent, MAX_QUESTION_SECONDS))
  );
}

// Reading window.localStorage itself throws when the browser blocks storage.
export function browserStore(): KeyStore | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

// Storage can be full, blocked or edited by hand: none of that may break a test.
export function readUnsent(
  store: KeyStore | null,
  attempt: string,
): AnswerChange[] {
  try {
    const raw: unknown = JSON.parse(store?.getItem(keyOf(attempt)) ?? "[]");
    return Array.isArray(raw) ? raw.filter(isChange) : [];
  } catch {
    return [];
  }
}

// Another tab on the same attempt shares this copy, so its changes are kept: the
// higher seq wins for each question. An entry the server already has stays until
// the attempt ends, and does no harm: restore() takes only newer ones.
export function mergeUnsent(
  store: KeyStore | null,
  attempt: string,
  changes: readonly AnswerChange[],
): void {
  const held = new Map(readUnsent(store, attempt).map((c) => [c.position, c]));
  for (const change of changes) {
    const other = held.get(change.position);
    if (!other || change.seq >= other.seq) held.set(change.position, change);
  }
  writeUnsent(
    store,
    attempt,
    Array.from(held.values()).sort((a, b) => a.position - b.position),
  );
}

export function writeUnsent(
  store: KeyStore | null,
  attempt: string,
  changes: readonly AnswerChange[],
): void {
  try {
    if (changes.length === 0) store?.removeItem(keyOf(attempt));
    else store?.setItem(keyOf(attempt), JSON.stringify(changes));
  } catch {
    // The answers are still in memory and are sent as usual.
  }
}
