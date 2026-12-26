export type StoredAttemptPosition = {
  position: number;
  pending: boolean;
};

export type PositionStore = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export const ATTEMPT_POSITION_PREFIX = "cmat-position:";

const validId = (value: string) =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);

const key = (attempt: string, client: string) =>
  `${ATTEMPT_POSITION_PREFIX}${encodeURIComponent(attempt)}:${client}`;

export function browserPositionStore(): PositionStore | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

export function readAttemptPosition(
  store: PositionStore | null,
  attempt: string,
  client: string,
): StoredAttemptPosition | null {
  if (!store || !validId(attempt) || !validId(client)) return null;
  try {
    const raw = store.getItem(key(attempt, client));
    if (!raw) return null;
    const value: unknown = JSON.parse(raw);
    if (typeof value !== "object" || value === null) return null;
    const position = (value as { position?: unknown }).position;
    const pending = (value as { pending?: unknown }).pending;
    if (
      typeof position !== "number" ||
      !Number.isSafeInteger(position) ||
      position < 0 ||
      position > 9999 ||
      typeof pending !== "boolean"
    ) {
      return null;
    }
    return { position, pending };
  } catch {
    return null;
  }
}

export function writeAttemptPosition(
  store: PositionStore | null,
  attempt: string,
  client: string,
  position: number,
  pending: boolean,
): void {
  if (
    !store ||
    !validId(attempt) ||
    !validId(client) ||
    !Number.isSafeInteger(position) ||
    position < 0 ||
    position > 9999
  ) {
    return;
  }
  try {
    store.setItem(key(attempt, client), JSON.stringify({ position, pending }));
  } catch {
    // Blocked storage must not stop the online attempt from working.
  }
}

export function removeAttemptPosition(
  store: PositionStore | null,
  attempt: string,
  client: string,
): void {
  if (!store || !validId(attempt) || !validId(client)) return;
  try {
    store.removeItem(key(attempt, client));
  } catch {
    // Blocked storage must not stop the online attempt from working.
  }
}
