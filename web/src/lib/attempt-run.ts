// A test attempt that the server keeps (T-051, T-053). The database does the
// state machine, the deadline and the grading (supabase/migrations/
// 20261216000000_attempts.sql); the parts here are the ones either side of a
// call: reading what the server sent, working out the clock from its time, and
// keeping answers that have not been saved yet so none is lost or sent twice.
// This is not lib/attempt.ts, which keeps the guest's unfinished sample.

import { z } from "zod";

import { MAX_QUESTION_SECONDS } from "./question-time";

export { addQuestionSeconds, MAX_QUESTION_SECONDS } from "./question-time";

export const ATTEMPT_STATUSES = [
  "in_progress",
  "submitted",
  "expired",
] as const;
export type AttemptStatus = (typeof ATTEMPT_STATUSES)[number];

const choice = z.number().int().min(0).max(3);

// A numeric answer is a finite number the tables can hold (abs below 1e15).
const numeric = z.number().finite().lt(1e15).gt(-1e15);

const questionSchema = z
  .object({
    position: z.number().int().min(0),
    section: z.string(),
    stem: z.string(),
    options: z.array(z.string()),
    // A database without migration 20261219000000 sends neither kind nor unit:
    // that is a four-option question.
    kind: z.enum(["choice", "numeric"]).optional(),
    unit: z.string().nullable().optional(),
    chosen: choice.nullable(),
    // The number typed for a numeric question.
    number: numeric.nullable().optional(),
    flagged: z.boolean(),
    seq: z.number().int().min(0),
    // Monotonic server revision for optimistic concurrency across clients.
    revision: z.number().int().min(0).optional().default(0),
    // Present after the timing migration; null means this question has not
    // accumulated a visible-time tick yet.
    secondsSpent: z
      .number()
      .int()
      .min(0)
      .max(MAX_QUESTION_SECONDS)
      .nullable()
      .optional(),
    // Only present once the attempt is over (20261224000300).
    questionId: z.string().optional(),
    // Only present once the attempt is over. A numeric question has a null
    // `correct`, a four-option one has a null `correctNumber`.
    correct: choice.nullable().optional(),
    correctNumber: numeric.nullable().optional(),
    tolerance: z.number().finite().min(0).nullable().optional(),
    explanation: z.unknown().optional(),
  })
  .refine(
    (q) => q.options.length === (q.kind === "numeric" ? 0 : 4),
    "a four-option question has four options and a numeric one has none",
  );

const resultSchema = z.object({
  score: z.number(),
  correct: z.number().int().min(0),
  wrong: z.number().int().min(0),
  blank: z.number().int().min(0),
  sections: z.record(
    z.string(),
    z.object({
      total: z.number().int(),
      correct: z.number().int(),
      wrong: z.number().int(),
      blank: z.number().int(),
    }),
  ),
  submittedAt: z.string(),
  marksPerCorrect: z.number().nonnegative().optional(),
  marksLostPerWrong: z.number().nonnegative().optional(),
});

export const attemptViewSchema = z.object({
  id: z.string(),
  test: z.string(),
  title: z.string(),
  status: z.enum(ATTEMPT_STATUSES),
  startedAt: z.string(),
  endsAt: z.string(),
  serverNow: z.string(),
  timingTracked: z.boolean().optional().default(false),
  currentPosition: z.number().int().min(0).optional().default(0),
  positionRevision: z.number().int().min(0).optional().default(0),
  questions: z.array(questionSchema),
  result: resultSchema.nullable(),
});

export type AttemptView = z.infer<typeof attemptViewSchema>;
export type AttemptQuestion = AttemptView["questions"][number];

// What the server sent, or null when it is not an attempt. An open attempt that
// carries a key or a result is refused: it should never have left the database.
export function parseAttemptView(raw: unknown): AttemptView | null {
  const parsed = attemptViewSchema.safeParse(raw);
  if (!parsed.success) return null;
  const view = parsed.data;
  const open = view.status === "in_progress";
  if (open && view.result !== null) return null;
  if (
    open &&
    view.questions.some(
      (q) =>
        q.correct !== undefined ||
        q.correctNumber !== undefined ||
        q.tolerance !== undefined,
    )
  ) {
    return null;
  }
  if (!open && view.result === null) return null;
  return view;
}

// --- the clock --------------------------------------------------------------

// How far this device's clock is from the server's, in milliseconds. Add it to
// Date.now() to get server time. Measured when the view arrives, so a wrong
// device clock cannot give someone extra time: the server decides at the bell.
export function clockOffset(view: AttemptView, deviceNow: number): number {
  const server = Date.parse(view.serverNow);
  return Number.isFinite(server) ? server - deviceNow : 0;
}

// Whole seconds left, never below 0. Rounds up, so the clock shows 0:00 only
// when the time has really run out.
export function secondsLeft(
  view: AttemptView,
  offset: number,
  deviceNow: number,
): number {
  const ends = Date.parse(view.endsAt);
  if (!Number.isFinite(ends)) return 0;
  return Math.max(0, Math.ceil((ends - (deviceNow + offset)) / 1000));
}

// --- answers not saved yet --------------------------------------------------

export type AnswerChange = {
  position: number;
  chosen: number | null;
  // The typed number of a numeric question (then chosen stays null). Left out
  // for a four-option question.
  number?: number | null;
  flagged: boolean;
  // Cumulative visible seconds spent on this question, when timing is enabled.
  secondsSpent?: number;
  // Counts up with every change on this device. The server keeps the highest.
  seq: number;
  // The server revision this edit was based on. Optional only for old local queues.
  baseRevision?: number;
  // Stable UUID for this tab/client; used with seq to identify an exact retry.
  clientId?: string;
  // Stable across retries, including a reload after a lost response.
  operationId?: string;
  // Local-only marker: the operation has been sent but is not acknowledged.
  inFlight?: boolean;
};

export type Pending = ReadonlyMap<number, AnswerChange>;

// Records a change. Only the newest change to a question is kept, because the
// server would throw the older one away anyway.
export function queueChange(pending: Pending, change: AnswerChange): Pending {
  const have = pending.get(change.position);
  if (have && have.seq >= change.seq) return pending;
  const secondsSpent = Math.max(
    have?.secondsSpent ?? 0,
    change.secondsSpent ?? 0,
  );
  return new Map(pending).set(change.position, {
    ...change,
    ...(have?.secondsSpent === undefined && change.secondsSpent === undefined
      ? {}
      : { secondsSpent }),
  });
}

// The next number for a change: above every seq on the server and in the queue.
export function nextSeq(view: AttemptView, pending: Pending): number {
  let top = 0;
  for (const q of view.questions) top = Math.max(top, q.seq);
  for (const change of pending.values()) top = Math.max(top, change.seq);
  return top + 1;
}

// The body of a save call, oldest position first. Empty when nothing waits.
export function savePayload(pending: Pending): AnswerChange[] {
  return Array.from(pending.values())
    .sort((a, b) => a.position - b.position)
    .map((item) => {
      const change = { ...item };
      delete change.inFlight;
      return change;
    });
}

// After a save has been accepted: forget what was sent, but keep any question
// that was changed again while the call was on its way.
export function afterSave(
  pending: Pending,
  sent: readonly AnswerChange[],
  accepted: readonly {
    position: number;
    seq: number;
    operationId?: string;
  }[] = sent,
): Pending {
  const left = new Map(pending);
  for (const item of sent) {
    const ack = accepted.find((candidate) =>
      candidate.operationId && item.operationId
        ? candidate.operationId === item.operationId
        : candidate.position === item.position && candidate.seq === item.seq,
    );
    const current = left.get(item.position);
    if (
      ack &&
      (current?.operationId
        ? current.operationId === item.operationId
        : current?.seq === item.seq)
    ) {
      left.delete(item.position);
    }
  }
  return left;
}

// Puts what the account holds under what this device has not sent yet, for
// carrying on in another browser: the device's own newer change wins.
export function withPending(
  view: AttemptView,
  pending: Pending,
): AttemptQuestion[] {
  return view.questions.map((q) => {
    const change = pending.get(q.position);
    if (!change) return q;
    return {
      ...q,
      chosen: change.chosen,
      ...(change.number === undefined ? {} : { number: change.number }),
      flagged: change.flagged,
      ...(change.secondsSpent === undefined
        ? {}
        : { secondsSpent: Math.max(q.secondsSpent ?? 0, change.secondsSpent) }),
      seq: change.seq,
    };
  });
}

// --- the save call ----------------------------------------------------------

export type SaveAccepted = {
  position: number;
  seq: number;
  revision: number;
  acceptedRevision?: number;
  currentSeq?: number;
  operationId?: string;
  chosen?: number | null;
  number?: number | null;
  flagged?: boolean;
  secondsSpent?: number | null;
};

export type SaveConflict = {
  position: number;
  seq: number;
  revision: number;
  currentSeq?: number;
  operationId?: string;
  chosen: number | null;
  number: number | null;
  flagged: boolean;
  secondsSpent: number | null;
};

export type SaveResult = {
  saved: boolean;
  status: AttemptStatus;
  accepted: SaveAccepted[];
  conflicts: SaveConflict[];
};

export function parseSaveResult(raw: unknown): SaveResult | null {
  const parsed = z
    .object({
      saved: z.boolean(),
      status: z.enum(ATTEMPT_STATUSES),
      accepted: z
        .array(
          z.object({
            position: z.number().int().min(0),
            seq: z.number().int().min(0),
            revision: z.number().int().min(0),
            acceptedRevision: z.number().int().min(1).optional(),
            currentSeq: z.number().int().min(0).optional(),
            operationId: z.string().uuid().optional(),
            chosen: choice.nullable().optional(),
            number: numeric.nullable().optional(),
            flagged: z.boolean().optional(),
            secondsSpent: z
              .number()
              .int()
              .min(0)
              .max(MAX_QUESTION_SECONDS)
              .nullable()
              .optional(),
          }),
        )
        .optional()
        .default([]),
      conflicts: z
        .array(
          z.object({
            position: z.number().int().min(0),
            seq: z.number().int().min(0),
            revision: z.number().int().min(0),
            currentSeq: z.number().int().min(0).optional(),
            operationId: z.string().uuid().optional(),
            chosen: choice.nullable(),
            number: numeric.nullable(),
            flagged: z.boolean(),
            secondsSpent: z
              .number()
              .int()
              .min(0)
              .max(MAX_QUESTION_SECONDS)
              .nullable(),
          }),
        )
        .optional()
        .default([]),
    })
    .safeParse(raw);
  return parsed.success ? parsed.data : null;
}

// What the test screen should do next. A save that is refused because the
// attempt is over means: stop the clock and fetch the result.
export function nextStep(
  result:
    (Pick<SaveResult, "status"> & Partial<Pick<SaveResult, "saved">>) | null,
): "keep-going" | "fetch-result" | "retry" {
  if (result === null) return "retry";
  return result.status === "in_progress" ? "keep-going" : "fetch-result";
}
