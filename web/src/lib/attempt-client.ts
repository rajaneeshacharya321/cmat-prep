// The browser side of a server-kept test (T-051, T-053): one object per attempt
// that starts or resumes it, takes answer changes, sends them in batches and
// submits. It talks to app/api/attempts and uses the pure parts in
// attempt-run.ts. Nothing here touches the DOM, so it is tested with a fake
// fetch. The guest sample (lib/attempt.ts) does not use it.

import {
  afterSave,
  clockOffset,
  nextSeq,
  nextStep,
  parseAttemptView,
  parseSaveResult,
  queueChange,
  savePayload,
  secondsLeft,
  withPending,
  type AnswerChange,
  type AttemptQuestion,
  type AttemptView,
  type Pending,
  type SaveConflict,
} from "./attempt-run";
import { timedFetch } from "./timed-fetch";

export type FetchLike = (
  input: string,
  init?: {
    method?: string;
    headers?: Record<string, string>;
    body?: string;
  },
) => Promise<{ status: number; json(): Promise<unknown> }>;

export type AttemptErrorCode =
  | "accounts_off"
  | "not_set_up"
  | "not_signed_in"
  | "not_found"
  | "bad_input"
  | "rate_limited"
  | "too_large"
  | "test_expired"
  | "too_many_attempts"
  | "too_many_operations"
  | "server_error"
  | "answer_conflict"
  | "network";

// `retryable` is true when trying the same call again later can work.
export class AttemptError extends Error {
  constructor(
    readonly code: AttemptErrorCode,
    readonly status: number,
  ) {
    super(code);
  }
  get retryable() {
    return (
      this.code === "server_error" ||
      this.code === "network" ||
      this.code === "rate_limited"
    );
  }
}

const CODES: readonly AttemptErrorCode[] = [
  "accounts_off",
  "not_set_up",
  "not_signed_in",
  "not_found",
  "bad_input",
  "rate_limited",
  "too_large",
  "test_expired",
  "too_many_attempts",
  "too_many_operations",
  "server_error",
];

export type AttemptClientOptions = {
  fetch?: FetchLike;
  base?: string;
  now?: () => number;
  // A change is numbered at least this high. The screen passes the clock,
  // keeping local ordering monotonic across tabs.
  seqFloor?: () => number;
  // One UUID per client/tab. Retries keep the same identity and sequence.
  clientId?: string;
  // Receives only validated server views; offline snapshot restores do not call it.
  onView?: (view: AttemptView) => void;
};

export function createAttemptClient(options: AttemptClientOptions = {}) {
  const doFetch: FetchLike = options.fetch ?? timedFetch;
  const base = options.base ?? "/api/attempts";
  const now = options.now ?? (() => Date.now());
  const seqFloor = options.seqFloor ?? (() => 0);
  const clientId = options.clientId ?? crypto.randomUUID();

  let view: AttemptView | null = null;
  let offset = 0;
  let pending: Pending = new Map();
  let inFlight: Pending = new Map();
  let conflicts = new Map<number, SaveConflict>();
  const allPending = () => new Map([...inFlight, ...pending]);
  let flushing: Promise<boolean> | null = null;
  let syncStarted = false;
  let syncTimer: ReturnType<typeof setTimeout> | null = null;
  let syncDelay = 5_000;
  let channel: BroadcastChannel | null = null;
  let syncEvents: (() => void) | null = null;
  let desiredPosition: number | null = null;
  let sendingPosition: number | null = null;
  let positionFlush: Promise<void> | null = null;

  async function call(
    path: string,
    method: "GET" | "POST",
    body?: unknown,
  ): Promise<unknown> {
    let response;
    try {
      response = await doFetch(`${base}${path}`, {
        method,
        headers:
          body === undefined ? {} : { "Content-Type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch {
      throw new AttemptError("network", 0);
    }
    let data: unknown = null;
    try {
      data = await response.json();
    } catch {
      data = null;
    }
    if (response.status === 200) return data;
    const named = (data as { error?: unknown } | null)?.error;
    const code = CODES.find((c) => c === named) ?? "server_error";
    throw new AttemptError(code, response.status);
  }

  function take(raw: unknown): AttemptView {
    let next = parseAttemptView(raw);
    if (next === null) throw new AttemptError("server_error", 200);
    const previous = view;
    const stalePosition =
      previous !== null && next.positionRevision < previous.positionRevision;
    // A move still waiting, or on its way to the server.
    const ownPosition = desiredPosition ?? sendingPosition;
    const hasPendingPosition = ownPosition !== null;
    // A delayed GET/POST response must not move the shared cursor backwards.
    if (stalePosition && previous) {
      next = {
        ...next,
        currentPosition: previous.currentPosition,
        positionRevision: previous.positionRevision,
      };
    }
    // Keep the newest local navigation visible while its serialized write waits.
    if (ownPosition !== null) {
      next = { ...next, currentPosition: ownPosition };
    }
    view = next;
    offset = clockOffset(next, now());
    try {
      if (!stalePosition && !hasPendingPosition) options.onView?.(next);
    } catch {
      // A local snapshot write must never break the live attempt.
    }
    for (const [position, conflict] of conflicts) {
      const canonical = next.questions.find((q) => q.position === position);
      if (canonical && canonical.revision !== conflict.revision) {
        conflicts.set(position, {
          ...conflict,
          revision: canonical.revision,
          chosen: canonical.chosen,
          number: canonical.number ?? null,
          flagged: canonical.flagged,
          secondsSpent: canonical.secondsSpent ?? null,
        });
      }
    }
    if (next.status !== "in_progress") {
      desiredPosition = null;
      stopSync();
    }
    return next;
  }

  function need(): AttemptView {
    if (view === null) throw new Error("no attempt: call start or resume");
    return view;
  }

  async function refreshCurrent(): Promise<AttemptView> {
    const current = need();
    return take(await call(`/${current.id}`, "GET"));
  }

  async function drainPosition(): Promise<void> {
    while (desiredPosition !== null) {
      const position = desiredPosition;
      desiredPosition = null;
      sendingPosition = position;
      try {
        const current = need();
        // A newer navigation made during this request remains queued in order.
        const reply = await call(`/${current.id}/position`, "POST", {
          position,
        });
        sendingPosition = null;
        take(reply);
      } catch (error) {
        sendingPosition = null;
        if (desiredPosition === null) desiredPosition = position;
        throw error;
      }
    }
  }

  function flushPosition(): Promise<void> {
    if (!positionFlush) {
      const running = drainPosition();
      positionFlush = running.then(
        () => {
          positionFlush = null;
          if (desiredPosition !== null) {
            void flushPosition().catch(() => undefined);
          }
        },
        (error: unknown) => {
          positionFlush = null;
          throw error;
        },
      );
    }
    return positionFlush;
  }

  function stopSync() {
    if (!syncStarted) return;
    syncStarted = false;
    if (syncTimer !== null) clearTimeout(syncTimer);
    syncTimer = null;
    channel?.close();
    channel = null;
    syncEvents?.();
    syncEvents = null;
  }

  function startSync() {
    if (
      syncStarted ||
      typeof window === "undefined" ||
      typeof document === "undefined" ||
      need().status !== "in_progress"
    )
      return;
    syncStarted = true;
    const attemptId = need().id;
    if (typeof BroadcastChannel !== "undefined") {
      channel = new BroadcastChannel(`cmat-attempt:${attemptId}`);
      channel.onmessage = (event: MessageEvent<unknown>) => {
        const message = event.data as { attemptId?: unknown } | null;
        if (message?.attemptId === need().id) {
          void refreshCurrent().catch(() => undefined);
        }
      };
    }
    let syncing = false;
    const refreshNow = () => {
      if (
        syncing ||
        !view ||
        view.status !== "in_progress" ||
        document.visibilityState === "hidden"
      )
        return;
      syncing = true;
      void (async () => {
        let failed = false;
        // Reconnect/focus/poll must drain this tab's persisted answer queue as
        // well as its cursor. Keep the order deterministic: flush writes before
        // fetching the canonical view so the GET cannot race ahead of a save.
        try {
          await flushPending();
        } catch {
          failed = true;
        }
        try {
          await flushPosition();
        } catch {
          failed = true;
        }
        try {
          await refreshCurrent();
          syncDelay = failed ? Math.min(syncDelay * 2, 30_000) : 5_000;
        } catch {
          syncDelay = Math.min(syncDelay * 2, 30_000);
        } finally {
          syncing = false;
        }
      })();
    };
    const poll = () => {
      if (!syncStarted || !view || view.status !== "in_progress") {
        stopSync();
        return;
      }
      if (document.visibilityState !== "hidden") refreshNow();
      syncTimer = setTimeout(poll, syncDelay);
    };
    const onVisibility = () => {
      if (document.visibilityState !== "hidden") refreshNow();
    };
    window.addEventListener("focus", refreshNow);
    window.addEventListener("online", refreshNow);
    document.addEventListener("visibilitychange", onVisibility);
    syncEvents = () => {
      window.removeEventListener("focus", refreshNow);
      window.removeEventListener("online", refreshNow);
      document.removeEventListener("visibilitychange", onVisibility);
    };
    syncTimer = setTimeout(poll, syncDelay);
  }

  async function sendPending(): Promise<boolean> {
    const current = need();
    // Upgrade legacy entries once, then keep sent operations separate from
    // newer local edits until the server explicitly acknowledges their IDs.
    const upgrade = (source: Pending): Pending => {
      const next = new Map(source);
      for (const [position, change] of source) {
        if (!change.operationId) {
          next.set(position, {
            ...change,
            operationId: crypto.randomUUID(),
            seq: change.seq + 1,
          });
        }
      }
      return next;
    };
    pending = new Map(
      Array.from(upgrade(pending), ([position, change]) => {
        const unsent = { ...change };
        delete unsent.inFlight;
        return [position, unsent];
      }),
    );
    inFlight = new Map(
      Array.from(upgrade(inFlight), ([position, change]) => [
        position,
        { ...change, inFlight: true },
      ]),
    );

    const nextPending = new Map(pending);
    const nextFlight = new Map(inFlight);
    for (const [position, change] of pending) {
      if (!nextFlight.has(position) && !conflicts.has(position)) {
        nextFlight.set(position, {
          ...change,
          inFlight: true,
          baseRevision:
            change.baseRevision ??
            current.questions.find((q) => q.position === position)?.revision ??
            0,
          clientId: change.clientId ?? clientId,
        });
        nextPending.delete(position);
      }
    }
    pending = nextPending;
    inFlight = nextFlight;

    const sendable = new Map(
      Array.from(inFlight).filter(([position]) => !conflicts.has(position)),
    );
    const sent = savePayload(sendable).map((change) => ({
      ...change,
      baseRevision:
        change.baseRevision ??
        current.questions.find((q) => q.position === change.position)
          ?.revision ??
        0,
      clientId: change.clientId ?? clientId,
    }));
    if (sent.length === 0) return true;
    const result = parseSaveResult(
      await call(`/${current.id}/answers`, "POST", { answers: sent }),
    );
    const step = nextStep(result);
    if (step === "retry" || !result)
      throw new AttemptError("server_error", 200);
    if (step === "fetch-result") return false;

    const acceptedByPosition = new Map(
      result.accepted.map((item) => [item.position, item]),
    );
    const sentByPosition = new Map(sent.map((item) => [item.position, item]));
    if (view?.id === current.id) {
      const questions = view.questions.map((question) => {
        const accepted = acceptedByPosition.get(question.position);
        const sentChange = sentByPosition.get(question.position);
        if (
          accepted &&
          sentChange &&
          (accepted.operationId && sentChange.operationId
            ? accepted.operationId === sentChange.operationId
            : accepted.seq === sentChange.seq)
        ) {
          // A replay may acknowledge an older operation after another client
          // has changed the same question. Never roll the view backwards.
          if (accepted.revision < question.revision) return question;
          const secondsSpent = accepted.secondsSpent ?? sentChange.secondsSpent;
          return {
            ...question,
            chosen:
              accepted.chosen === undefined
                ? sentChange.chosen
                : accepted.chosen,
            ...(accepted.number !== undefined
              ? { number: accepted.number }
              : sentChange.number === undefined
                ? {}
                : { number: sentChange.number }),
            flagged: accepted.flagged ?? sentChange.flagged,
            seq: accepted.currentSeq ?? sentChange.seq,
            revision: accepted.revision,
            ...(secondsSpent === undefined || secondsSpent === null
              ? {}
              : {
                  secondsSpent: Math.max(
                    question.secondsSpent ?? 0,
                    secondsSpent,
                  ),
                }),
          };
        }
        const conflict = result.conflicts.find(
          (item) => item.position === question.position,
        );
        if (!conflict) return question;
        return {
          ...question,
          chosen: conflict.chosen,
          ...(question.kind === "numeric" ? { number: conflict.number } : {}),
          flagged: conflict.flagged,
          seq: conflict.currentSeq ?? conflict.seq,
          revision: conflict.revision,
          secondsSpent: conflict.secondsSpent,
        };
      });
      view = { ...view, questions };
    }

    const remainingFlight = new Map(afterSave(inFlight, sent, result.accepted));
    const remainingPending = new Map(pending);
    for (const accepted of result.accepted) {
      const sentChange = sentByPosition.get(accepted.position);
      const localChange = remainingPending.get(accepted.position);
      const matchesSent = sentChange
        ? accepted.operationId && sentChange.operationId
          ? accepted.operationId === sentChange.operationId
          : accepted.seq === sentChange.seq
        : false;
      if (
        matchesSent &&
        sentChange &&
        localChange &&
        localChange.seq !== accepted.seq &&
        localChange.baseRevision === sentChange.baseRevision &&
        (accepted.acceptedRevision ?? accepted.revision) === accepted.revision
      ) {
        remainingPending.set(accepted.position, {
          ...localChange,
          baseRevision: accepted.revision,
        });
      }
    }
    inFlight = remainingFlight;
    pending = remainingPending;
    const nextConflicts = new Map(conflicts);
    for (const accepted of result.accepted) {
      nextConflicts.delete(accepted.position);
    }
    for (const conflict of result.conflicts) {
      nextConflicts.set(conflict.position, conflict);
    }
    conflicts = nextConflicts;
    if (result.accepted.length > 0) {
      channel?.postMessage({ attemptId: current.id });
    }
    return true;
  }

  async function flushPending(): Promise<boolean> {
    while (flushing) await flushing.catch(() => undefined);
    flushing = sendPending();
    try {
      return await flushing;
    } finally {
      flushing = null;
    }
  }

  return {
    // Starts a test, or returns the open attempt the student already has.
    async start(slug: string): Promise<AttemptView> {
      pending = new Map();
      inFlight = new Map();
      conflicts.clear();
      const next = take(await call("", "POST", { test: slug }));
      // The list screen only starts an attempt and navigates away. The
      // resumed screen owns the polling lifecycle.
      return next;
    },

    // Picks an attempt up again, for a reload or another browser.
    async resume(id: string): Promise<AttemptView> {
      pending = new Map();
      inFlight = new Map();
      conflicts.clear();
      const next = take(await call(`/${id}`, "GET"));
      startSync();
      return next;
    },

    // Reconstructs a validated, key-free snapshot after an offline GET failure.
    // This deliberately does not call onView: a local fallback must not refresh
    // the snapshot timestamp or make stale server time appear current.
    restoreOffline(snapshot: AttemptView): void {
      const restored = parseAttemptView(snapshot);
      if (!restored || restored.status !== "in_progress") {
        throw new AttemptError("server_error", 200);
      }
      view = restored;
      offset = clockOffset(restored, now());
      startSync();
    },

    get view() {
      return view;
    },

    // The questions as the student should see them now: the server's answers
    // with this device's unsent changes on top.
    get questions(): AttemptQuestion[] {
      return view ? withPending(view, allPending()) : [];
    },

    get unsaved() {
      return pending.size + inFlight.size;
    },

    get positionPending() {
      return desiredPosition !== null || positionFlush !== null;
    },

    get conflicts(): SaveConflict[] {
      return Array.from(conflicts.values());
    },

    // Call when the attempt screen is unmounted.
    dispose() {
      stopSync();
      channel?.close();
      channel = null;
    },

    // Discard this device's stale value and keep the canonical server answer.
    useServerAnswer(position: number) {
      const remaining = new Map(pending);
      const sending = new Map(inFlight);
      remaining.delete(position);
      sending.delete(position);
      pending = remaining;
      inFlight = sending;
      conflicts.delete(position);
    },

    // Explicitly reapply this device's value against the latest server revision.
    reapplyLocalAnswer(position: number): boolean {
      const conflict = conflicts.get(position);
      const change = pending.get(position) ?? inFlight.get(position);
      if (!conflict || !change) return false;
      const newerUnsent = pending.get(position);
      const local = { ...change };
      delete local.inFlight;
      const rebased = newerUnsent
        ? {
            ...newerUnsent,
            baseRevision: conflict.revision,
            clientId,
          }
        : {
            ...local,
            baseRevision: conflict.revision,
            clientId,
            operationId: crypto.randomUUID(),
            seq: Math.max(
              change.seq + 1,
              nextSeq(need(), allPending()),
              seqFloor(),
            ),
          };
      const remaining = new Map(pending);
      const sending = new Map(inFlight);
      remaining.set(position, rebased);
      sending.delete(position);
      pending = remaining;
      inFlight = sending;
      conflicts.delete(position);
      return true;
    },

    // What still has to be sent, for keeping in the browser.
    get changes(): AnswerChange[] {
      return [...inFlight.values(), ...pending.values()].sort(
        (a, b) => a.position - b.position || a.seq - b.seq,
      );
    },

    // Puts back changes kept from before a reload: only those newer than what
    // the server holds, for a question of this attempt while it is open.
    restore(changes: readonly AnswerChange[]) {
      const current = need();
      if (current.status !== "in_progress") return;
      let nextPending: Pending = new Map(pending);
      const nextFlight = new Map(inFlight);
      const ordered = [...changes].sort(
        (a, b) => a.position - b.position || a.seq - b.seq,
      );
      for (const change of ordered) {
        const held = current.questions.find(
          (q) => q.position === change.position,
        );
        const answerMatchesKind =
          held?.kind === "numeric"
            ? change.chosen === null
            : change.number === undefined;
        const hasRevisionIdentity =
          typeof change.baseRevision === "number" &&
          typeof change.clientId === "string";
        if (
          held &&
          answerMatchesKind &&
          (hasRevisionIdentity || change.seq > held.seq)
        ) {
          const restored: AnswerChange = {
            ...change,
            baseRevision: change.baseRevision ?? held.revision,
            clientId: change.clientId ?? clientId,
            operationId: change.operationId ?? crypto.randomUUID(),
          };
          if (change.inFlight) {
            const existing = nextFlight.get(change.position);
            if (!existing || restored.seq < existing.seq) {
              if (existing) {
                const unsent = { ...existing };
                delete unsent.inFlight;
                nextPending = new Map(queueChange(nextPending, unsent));
              }
              nextFlight.set(change.position, {
                ...restored,
                inFlight: true,
              });
            } else {
              nextPending = new Map(queueChange(nextPending, restored));
            }
          } else {
            nextPending = new Map(queueChange(nextPending, restored));
          }
        }
      }
      pending = nextPending;
      inFlight = nextFlight;
    },

    secondsLeft(): number {
      return view ? secondsLeft(view, offset, now()) : 0;
    },

    // Navigates to a question and persists the shared cursor. Writes are
    // serialized so rapid taps leave the last local navigation as the final write.
    setPosition(position: number): Promise<void> {
      const current = need();
      if (
        !Number.isSafeInteger(position) ||
        !current.questions.some((question) => question.position === position)
      ) {
        return Promise.reject(new AttemptError("bad_input", 400));
      }
      if (current.status !== "in_progress") return Promise.resolve();
      desiredPosition = position;
      view = { ...current, currentPosition: position };
      return flushPosition();
    },

    // Records a tick or a flag. Does not send: call flush, or let a timer do it.
    // For a numeric question pass chosen = null and the typed number (null clears
    // it). Leave `number` out for a four-option question.
    answer(
      position: number,
      chosen: number | null,
      flagged: boolean,
      number?: number | null,
      secondsSpent?: number,
    ) {
      const current = need();
      const held = withPending(current, allPending()).find(
        (q) => q.position === position,
      );
      const changed =
        !held ||
        held.chosen !== chosen ||
        held.flagged !== flagged ||
        (number !== undefined && (held.number ?? null) !== number);
      // A timing tick or another edit must not implicitly resolve a conflict.
      // Only the explicit keep/reapply actions may change its base revision.
      if (conflicts.has(position)) return;
      const previous = pending.get(position) ?? inFlight.get(position);
      if (previous && !changed) {
        const updated = {
          ...previous,
          ...(secondsSpent === undefined
            ? {}
            : {
                secondsSpent: Math.max(
                  previous.secondsSpent ?? 0,
                  secondsSpent,
                ),
              }),
        };
        if (pending.has(position)) {
          pending = new Map(pending).set(position, {
            ...updated,
            operationId: crypto.randomUUID(),
            seq: previous.seq + 1,
          });
        } else {
          // Never mutate an operation that may already have reached the server:
          // a retry must keep its original id and payload. Queue the timing tick
          // as a distinct operation behind it instead.
          pending = queueChange(pending, {
            ...updated,
            operationId: crypto.randomUUID(),
            seq: Math.max(previous.seq + 1, nextSeq(current, allPending())),
          });
        }
        return;
      }
      pending = queueChange(pending, {
        position,
        chosen,
        ...(number === undefined ? {} : { number }),
        flagged,
        ...(secondsSpent === undefined ? {} : { secondsSpent }),
        baseRevision: previous?.baseRevision ?? held?.revision ?? 0,
        clientId,
        operationId: crypto.randomUUID(),
        seq: Math.max(nextSeq(current, allPending()), changed ? seqFloor() : 0),
      });
    },

    // Sends what waits. One call at a time: a second flush while one is on its
    // way waits for it and then sends what was added meanwhile. Resolves false
    // when the attempt is over (fetch the result with refresh).
    async flush(): Promise<boolean> {
      return flushPending();
    },

    // Fetches the attempt again, keeping unsent changes. Gives the result and
    // the keys once the attempt is over.
    async refresh(): Promise<AttemptView> {
      const next = await refreshCurrent();
      await flushPosition();
      return view ?? next;
    },

    // Sends what waits, then submits. A failed last save that could work later
    // (network, server) is thrown and nothing is lost, so the student can press
    // submit again. Any other refusal of the save does not block the submit.
    async submit(): Promise<AttemptView> {
      try {
        // Again if something was ticked while a save was on its way. Bounded, so
        // a screen that never stops ticking cannot hold the submit back.
        for (let round = 0; round < 3; round += 1) {
          if (
            !(await this.flush()) ||
            (pending.size === 0 && inFlight.size === 0)
          )
            break;
          if (conflicts.size > 0) {
            throw new AttemptError("answer_conflict", 409);
          }
        }
        if (conflicts.size > 0) {
          throw new AttemptError("answer_conflict", 409);
        }
      } catch (error) {
        if (!(error instanceof AttemptError)) throw error;
        if (
          error.retryable ||
          error.code === "not_signed_in" ||
          error.code === "answer_conflict"
        )
          throw error;
      }
      const next = take(await call(`/${need().id}/submit`, "POST"));
      pending = new Map();
      inFlight = new Map();
      conflicts.clear();
      stopSync();
      return next;
    },
  };
}

export type AttemptClient = ReturnType<typeof createAttemptClient>;
