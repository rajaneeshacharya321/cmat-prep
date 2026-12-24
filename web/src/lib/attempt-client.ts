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
  | "server_error"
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
  "server_error",
];

export type AttemptClientOptions = {
  fetch?: FetchLike;
  base?: string;
  now?: () => number;
  // A change is numbered at least this high. The screen passes the clock, so two
  // tabs never give the same number and the later tick wins (t382).
  seqFloor?: () => number;
};

export function createAttemptClient(options: AttemptClientOptions = {}) {
  const doFetch: FetchLike = options.fetch ?? timedFetch;
  const base = options.base ?? "/api/attempts";
  const now = options.now ?? (() => Date.now());
  const seqFloor = options.seqFloor ?? (() => 0);

  let view: AttemptView | null = null;
  let offset = 0;
  let pending: Pending = new Map();
  let flushing: Promise<boolean> | null = null;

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
    const next = parseAttemptView(raw);
    if (next === null) throw new AttemptError("server_error", 200);
    view = next;
    offset = clockOffset(next, now());
    return next;
  }

  function need(): AttemptView {
    if (view === null) throw new Error("no attempt: call start or resume");
    return view;
  }

  async function sendPending(): Promise<boolean> {
    const current = need();
    const sent = savePayload(pending);
    if (sent.length === 0) return true;
    const result = parseSaveResult(
      await call(`/${current.id}/answers`, "POST", { answers: sent }),
    );
    const step = nextStep(result);
    if (step === "retry") throw new AttemptError("server_error", 200);
    // Accepted answers become part of the view. Otherwise they would vanish from
    // `questions`, and nextSeq would hand out a number the server already holds.
    if (result?.saved && view?.id === current.id) {
      const accepted = new Map(sent.map((c) => [c.position, c]));
      view = { ...view, questions: withPending(view, accepted) };
    }
    pending = afterSave(pending, sent);
    // The attempt ended while answers were on the way: the caller fetches the
    // result. The server kept whatever it accepted before the bell.
    return step === "keep-going";
  }

  return {
    // Starts a test, or returns the open attempt the student already has.
    async start(slug: string): Promise<AttemptView> {
      pending = new Map();
      return take(await call("", "POST", { slug }));
    },

    // Picks an attempt up again, for a reload or another browser.
    async resume(id: string): Promise<AttemptView> {
      pending = new Map();
      return take(await call(`/${id}`, "GET"));
    },

    get view() {
      return view;
    },

    // The questions as the student should see them now: the server's answers
    // with this device's unsent changes on top.
    get questions(): AttemptQuestion[] {
      return view ? withPending(view, pending) : [];
    },

    get unsaved() {
      return pending.size;
    },

    // What still has to be sent, for keeping in the browser.
    get changes(): AnswerChange[] {
      return savePayload(pending);
    },

    // Puts back changes kept from before a reload: only those newer than what
    // the server holds, for a question of this attempt while it is open.
    restore(changes: readonly AnswerChange[]) {
      const current = need();
      if (current.status !== "in_progress") return;
      for (const change of changes) {
        const held = current.questions.find(
          (q) => q.position === change.position,
        );
        const answerMatchesKind =
          held?.kind === "numeric"
            ? change.chosen === null
            : change.number === undefined;
        if (held && answerMatchesKind && change.seq > held.seq) {
          pending = queueChange(pending, change);
        }
      }
    },

    secondsLeft(): number {
      return view ? secondsLeft(view, offset, now()) : 0;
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
      // The screen also calls this just to record time. Only a changed answer or
      // flag goes to the clock, or a stale tab would outrank a newer tick.
      const held = withPending(current, pending).find(
        (q) => q.position === position,
      );
      const changed =
        !held ||
        held.chosen !== chosen ||
        held.flagged !== flagged ||
        (number !== undefined && (held.number ?? null) !== number);
      pending = queueChange(pending, {
        position,
        chosen,
        ...(number === undefined ? {} : { number }),
        flagged,
        ...(secondsSpent === undefined ? {} : { secondsSpent }),
        seq: Math.max(nextSeq(current, pending), changed ? seqFloor() : 0),
      });
    },

    // Sends what waits. One call at a time: a second flush while one is on its
    // way waits for it and then sends what was added meanwhile. Resolves false
    // when the attempt is over (fetch the result with refresh).
    async flush(): Promise<boolean> {
      while (flushing) await flushing.catch(() => undefined);
      flushing = sendPending();
      try {
        return await flushing;
      } finally {
        flushing = null;
      }
    },

    // Fetches the attempt again, keeping unsent changes. Gives the result and
    // the keys once the attempt is over.
    async refresh(): Promise<AttemptView> {
      return take(await call(`/${need().id}`, "GET"));
    },

    // Sends what waits, then submits. A failed last save that could work later
    // (network, server) is thrown and nothing is lost, so the student can press
    // submit again. Any other refusal of the save does not block the submit.
    async submit(): Promise<AttemptView> {
      try {
        // Again if something was ticked while a save was on its way. Bounded, so
        // a screen that never stops ticking cannot hold the submit back.
        for (let round = 0; round < 3; round += 1) {
          if (!(await this.flush()) || pending.size === 0) break;
        }
      } catch (error) {
        if (!(error instanceof AttemptError)) throw error;
        if (error.retryable || error.code === "not_signed_in") throw error;
      }
      const next = take(await call(`/${need().id}/submit`, "POST"));
      pending = new Map();
      return next;
    },
  };
}

export type AttemptClient = ReturnType<typeof createAttemptClient>;
