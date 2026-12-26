import {
  parseAttemptView,
  withPending,
  type AnswerChange,
  type AttemptView,
} from "./attempt-run";

export type AttemptSnapshotStore = Pick<
  Storage,
  "getItem" | "setItem" | "removeItem"
>;

const VERSION = 1;
const PREFIX = "cmat-attempt-view:v1:";
const MAX_AGE = 24 * 60 * 60 * 1000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type StoredSnapshot = { version: 1; savedAt: number; view: unknown };

const key = (attempt: string, client: string) =>
  `${PREFIX}${encodeURIComponent(attempt)}:${client}`;

function safeView(view: AttemptView): AttemptView | null {
  if (view.status !== "in_progress" || view.result !== null) return null;
  const questions = view.questions.map((question) => ({
    position: question.position,
    section: question.section,
    stem: question.stem,
    options: question.options,
    ...(question.kind === undefined ? {} : { kind: question.kind }),
    ...(question.unit === undefined ? {} : { unit: question.unit }),
    chosen: question.chosen,
    ...(question.number === undefined ? {} : { number: question.number }),
    flagged: question.flagged,
    seq: question.seq,
    revision: question.revision,
    ...(question.secondsSpent === undefined
      ? {}
      : { secondsSpent: question.secondsSpent }),
  }));
  return parseAttemptView({
    id: view.id,
    test: view.test,
    title: view.title,
    status: view.status,
    startedAt: view.startedAt,
    endsAt: view.endsAt,
    serverNow: view.serverNow,
    timingTracked: view.timingTracked,
    currentPosition: view.currentPosition,
    positionRevision: view.positionRevision,
    questions,
    result: null,
  });
}

export function writeAttemptSnapshot(
  store: AttemptSnapshotStore | null,
  attempt: string,
  client: string,
  view: AttemptView,
  now = Date.now(),
): boolean {
  if (
    !store ||
    !UUID.test(attempt) ||
    !UUID.test(client) ||
    view.id !== attempt
  )
    return false;
  const safe = safeView(view);
  if (!safe || !Number.isFinite(now)) return false;
  const record: StoredSnapshot = { version: VERSION, savedAt: now, view: safe };
  try {
    store.setItem(key(attempt, client), JSON.stringify(record));
    return true;
  } catch {
    return false;
  }
}

export function readAttemptSnapshot(
  store: AttemptSnapshotStore | null,
  attempt: string,
  client: string,
  now = Date.now(),
): AttemptView | null {
  if (
    !store ||
    !UUID.test(attempt) ||
    !UUID.test(client) ||
    !Number.isFinite(now)
  )
    return null;
  try {
    const raw = store.getItem(key(attempt, client));
    if (!raw) return null;
    const record = JSON.parse(raw) as Partial<StoredSnapshot>;
    if (
      record.version !== VERSION ||
      typeof record.savedAt !== "number" ||
      !Number.isFinite(record.savedAt) ||
      now < record.savedAt ||
      now - record.savedAt > MAX_AGE
    ) {
      store.removeItem(key(attempt, client));
      return null;
    }
    const view = parseAttemptView(record.view);
    if (!view || view.id !== attempt || view.status !== "in_progress") {
      store.removeItem(key(attempt, client));
      return null;
    }
    const serverNow = Date.parse(view.serverNow);
    if (!Number.isFinite(serverNow)) {
      store.removeItem(key(attempt, client));
      return null;
    }
    return parseAttemptView({
      ...view,
      serverNow: new Date(serverNow + (now - record.savedAt)).toISOString(),
    });
  } catch {
    return null;
  }
}

export function clearAttemptSnapshot(
  store: AttemptSnapshotStore | null,
  attempt: string,
  client: string,
): void {
  if (!store || !UUID.test(attempt) || !UUID.test(client)) return;
  try {
    store.removeItem(key(attempt, client));
  } catch {
    // Best-effort local cleanup; the server remains authoritative.
  }
}

export function restoreOfflineAttempt(
  store: AttemptSnapshotStore | null,
  attempt: string,
  client: string,
  changes: readonly AnswerChange[],
  now = Date.now(),
): AttemptView | null {
  const view = readAttemptSnapshot(store, attempt, client, now);
  if (!view) return null;
  const pending = new Map(changes.map((change) => [change.position, change]));
  return { ...view, questions: withPending(view, pending) };
}
