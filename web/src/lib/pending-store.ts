// Answers not yet on the server, kept in the browser per attempt (t223, T-051),
// so closing the tab without a network does not lose them. No validation
// library here: it is too heavy for a first load (T-171).

import type { AnswerChange } from "./attempt-run";

export type KeyStore = Pick<Storage, "getItem" | "setItem" | "removeItem">;

const keyOf = (attempt: string) => `cmat-unsent:${attempt}`;

const whole = (value: unknown): value is number =>
  Number.isInteger(value) && (value as number) >= 0;

function isChange(raw: unknown): raw is AnswerChange {
  if (typeof raw !== "object" || raw === null) return false;
  const c = raw as Record<string, unknown>;
  return (
    whole(c.position) &&
    whole(c.seq) &&
    typeof c.flagged === "boolean" &&
    (c.chosen === null || (whole(c.chosen) && c.chosen <= 3)) &&
    (c.number === undefined ||
      c.number === null ||
      Number.isFinite(c.number as number))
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
