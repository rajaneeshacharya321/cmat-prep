// What the attempt routes accept, in one place (T-036). A route file or
// attempts-api.ts asks these questions before any database call, so a bad id,
// slug or payload gets a clear 400 or 404 in the same envelope: {error: code}.
// The database still refuses anything it should; this is only sooner and
// clearer, and keeps junk out of the RPC arguments.

import { MAX_QUESTION_SECONDS, type AnswerChange } from "./attempt-run";

export type ApiResult = { status: number; body: unknown };

// The same envelope for every refusal.
export const fail = (status: number, error: string): ApiResult => ({
  status,
  body: { error },
});

const SLUG = /^[a-z0-9][a-z0-9-]{0,79}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const isUuid = (value: unknown): value is string =>
  typeof value === "string" && UUID.test(value);

export const isSlug = (value: unknown): value is string =>
  typeof value === "string" && SLUG.test(value);

// Postgres text cannot hold the NUL character: refuse it here with a 400, or the
// database call fails and the student gets a 502.
export const hasNul = (text: string) => text.includes("\u0000");

// A test has at most 500 answers (the save route already caps the body at
// 64 KB). Positions and sequence numbers are whole numbers the client counts
// up: positions stay under 10 000, sequence numbers within JavaScript's exact
// integers (the column is a bigint, so nothing in range overflows it).
export const MAX_ANSWERS = 500;
export const MAX_POSITION = 9999;

const wholeNumber = (value: unknown, max: number): value is number =>
  typeof value === "number" &&
  Number.isSafeInteger(value) &&
  value >= 0 &&
  value <= max;

// A typed answer: a finite number the tables can hold (the column checks abs < 1e15).
const typedNumber = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && Math.abs(value) < 1e15;

// A shared question cursor position, or null for malformed input.
export function readPosition(body: unknown): number | null {
  if (typeof body !== "object" || body === null) return null;
  const position = (body as { position?: unknown }).position;
  return wholeNumber(position, MAX_POSITION) ? position : null;
}

// The answers of a save call, or null when the body is not a list of them.
// `number` is the typed answer of a numeric question. It is optional, and the
// database decides whether it fits the question (a number for a four-option
// question, or a choice for a numeric one, is refused there as bad_input).
export function readAnswers(body: unknown): AnswerChange[] | null {
  if (typeof body !== "object" || body === null) return null;
  const list = (body as { answers?: unknown }).answers;
  if (!Array.isArray(list) || list.length > MAX_ANSWERS) return null;
  const out: AnswerChange[] = [];
  for (const item of list) {
    if (typeof item !== "object" || item === null) return null;
    const {
      position,
      chosen,
      flagged,
      seq,
      number,
      secondsSpent,
      baseRevision,
      clientId,
      operationId,
    } = item as Record<string, unknown>;
    if (!wholeNumber(position, MAX_POSITION)) return null;
    if (!wholeNumber(seq, Number.MAX_SAFE_INTEGER)) return null;
    if (!wholeNumber(baseRevision, Number.MAX_SAFE_INTEGER)) return null;
    if (!isUuid(clientId) || !isUuid(operationId)) return null;
    if (typeof flagged !== "boolean") return null;
    if (chosen !== null && !wholeNumber(chosen, 3)) return null;
    if (number !== undefined && number !== null && !typedNumber(number)) {
      return null;
    }
    if (
      secondsSpent !== undefined &&
      !wholeNumber(secondsSpent, MAX_QUESTION_SECONDS)
    ) {
      return null;
    }
    out.push({
      position,
      chosen,
      ...(number === undefined ? {} : { number }),
      ...(secondsSpent === undefined ? {} : { secondsSpent }),
      flagged,
      seq,
      baseRevision,
      clientId,
      operationId,
    });
  }
  return out;
}
