import { describe, expect, it } from "vitest";

import {
  addQuestionSeconds,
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
  type AttemptView,
  type Pending,
} from "./attempt-run";

function view(over: Partial<AttemptView> = {}): AttemptView {
  return {
    id: "a1",
    test: "mock-1",
    title: "Mock 1",
    status: "in_progress",
    startedAt: "2026-12-16T10:00:00.000Z",
    endsAt: "2026-12-16T11:30:00.000Z",
    serverNow: "2026-12-16T10:00:00.000Z",
    timingTracked: false,
    currentPosition: 0,
    positionRevision: 0,
    questions: [0, 1, 2].map((position) => ({
      position,
      section: "verbal",
      stem: `stem ${position}`,
      options: ["a", "b", "c", "d"],
      chosen: null,
      flagged: false,
      seq: 0,
      revision: 0,
    })),
    result: null,
    ...over,
  };
}

const change = (
  position: number,
  seq: number,
  chosen: number | null = 1,
): AnswerChange => ({ position, chosen, flagged: false, seq });

describe("parseAttemptView", () => {
  it("accepts an open attempt", () => {
    expect(parseAttemptView(view())).not.toBeNull();
  });

  it("refuses things that are not attempts", () => {
    expect(parseAttemptView(null)).toBeNull();
    expect(parseAttemptView({ id: "x" })).toBeNull();
    expect(parseAttemptView(view({ status: "weird" as never }))).toBeNull();
  });

  it("refuses a question with other than four options or a choice of 4", () => {
    const bad = view();
    bad.questions[0].options = ["a", "b"];
    expect(parseAttemptView(bad)).toBeNull();
    const high = view();
    high.questions[1].chosen = 4;
    expect(parseAttemptView(high)).toBeNull();
  });

  it("accepts a numeric question with no options and its typed number", () => {
    const v = view();
    v.questions[1] = {
      ...v.questions[1],
      options: [],
      kind: "numeric",
      unit: "hours",
      number: 7.2,
    };
    const parsed = parseAttemptView(v);
    expect(parsed?.questions[1]).toMatchObject({
      kind: "numeric",
      number: 7.2,
    });
  });

  it("refuses a numeric question with options, or a four-option one without", () => {
    const withOptions = view();
    withOptions.questions[0] = { ...withOptions.questions[0], kind: "numeric" };
    expect(parseAttemptView(withOptions)).toBeNull();
    const empty = view();
    empty.questions[0] = { ...empty.questions[0], options: [], kind: "choice" };
    expect(parseAttemptView(empty)).toBeNull();
  });

  it("refuses a number the tables cannot hold", () => {
    const huge = view();
    huge.questions[0] = {
      ...huge.questions[0],
      options: [],
      kind: "numeric",
      number: 1e15,
    };
    expect(parseAttemptView(huge)).toBeNull();
  });

  it("refuses an open attempt that carries a numeric key", () => {
    const keyed = view();
    keyed.questions[0] = {
      ...keyed.questions[0],
      options: [],
      kind: "numeric",
      correctNumber: 2,
    };
    expect(parseAttemptView(keyed)).toBeNull();
    const tolerant = view();
    tolerant.questions[0] = { ...tolerant.questions[0], tolerance: 0.01 };
    expect(parseAttemptView(tolerant)).toBeNull();
  });

  it("reads a finished attempt where a numeric key has a null correct", () => {
    const done = view({
      status: "submitted",
      result: {
        score: 2,
        correct: 2,
        wrong: 0,
        blank: 1,
        sections: {},
        submittedAt: "2026-12-16T11:00:00.000Z",
      },
    });
    done.questions[0] = {
      ...done.questions[0],
      correct: 1,
      correctNumber: null,
    };
    done.questions[1] = {
      ...done.questions[1],
      options: [],
      kind: "numeric",
      number: 2,
      correct: null,
      correctNumber: 2,
      tolerance: 0.01,
    };
    expect(parseAttemptView(done)).not.toBeNull();
  });

  it("keeps a typed number when this device's change is newer", () => {
    const v = view();
    v.questions[1] = { ...v.questions[1], options: [], kind: "numeric" };
    const pending = queueChange(new Map(), {
      position: 1,
      chosen: null,
      number: 2.5,
      flagged: false,
      seq: 3,
    });
    expect(withPending(v, pending)[1]).toMatchObject({ number: 2.5, seq: 3 });
    expect(withPending(v, pending)[0]).not.toHaveProperty("number");
  });
  it("refuses an open attempt that carries a key or a result", () => {
    const keyed = view();
    keyed.questions[0].correct = 2;
    expect(parseAttemptView(keyed)).toBeNull();
    const scored = view({
      result: {
        score: 1,
        correct: 1,
        wrong: 0,
        blank: 2,
        sections: {},
        submittedAt: "2026-12-16T10:05:00.000Z",
      },
    });
    expect(parseAttemptView(scored)).toBeNull();
  });

  it("wants a result once the attempt is over", () => {
    expect(parseAttemptView(view({ status: "submitted" }))).toBeNull();
    const done = view({
      status: "submitted",
      result: {
        score: 2,
        correct: 2,
        wrong: 0,
        blank: 1,
        sections: { verbal: { total: 3, correct: 2, wrong: 0, blank: 1 } },
        submittedAt: "2026-12-16T10:05:00.000Z",
      },
    });
    done.questions[0].correct = 1;
    expect(parseAttemptView(done)).not.toBeNull();
  });
});

describe("the clock", () => {
  it("counts down from the server's time, not the device's", () => {
    const v = view();
    // The device is 10 minutes fast.
    const deviceNow = Date.parse("2026-12-16T10:10:00.000Z");
    const offset = clockOffset(v, deviceNow);
    expect(offset).toBe(-600_000);
    expect(secondsLeft(v, offset, deviceNow)).toBe(90 * 60);
    expect(secondsLeft(v, offset, deviceNow + 60_000)).toBe(89 * 60);
  });

  it("rounds up and stops at zero", () => {
    const v = view();
    const ends = Date.parse(v.endsAt);
    expect(secondsLeft(v, 0, ends - 500)).toBe(1);
    expect(secondsLeft(v, 0, ends)).toBe(0);
    expect(secondsLeft(v, 0, ends + 60_000)).toBe(0);
  });

  it("copes with a time it cannot read", () => {
    expect(clockOffset(view({ serverNow: "nope" }), 5)).toBe(0);
    expect(secondsLeft(view({ endsAt: "nope" }), 0, 5)).toBe(0);
  });
});

describe("per-question timing", () => {
  it("adds only non-negative whole seconds and respects the cap", () => {
    expect(addQuestionSeconds(5, 1_000, 4_500)).toBe(8);
    expect(addQuestionSeconds(5, 4_500, 1_000)).toBe(5);
    expect(addQuestionSeconds(21_599, 0, 10_000)).toBe(21_600);
  });

  it("accepts tracked seconds and rejects a value beyond the cap", () => {
    const tracked = view({
      timingTracked: true,
      questions: [
        { ...view().questions[0], secondsSpent: 12 },
        ...view().questions.slice(1),
      ],
    });
    expect(parseAttemptView(tracked)?.questions[0].secondsSpent).toBe(12);
    const invalid = view({
      questions: [
        { ...view().questions[0], secondsSpent: 21_601 },
        ...view().questions.slice(1),
      ],
    });
    expect(parseAttemptView(invalid)).toBeNull();
  });

  it("preserves cumulative time when a later answer change omits it", () => {
    let pending: Pending = new Map();
    pending = queueChange(pending, {
      ...change(0, 1),
      secondsSpent: 24,
    });
    pending = queueChange(pending, change(0, 2, 3));
    expect(pending.get(0)?.secondsSpent).toBe(24);
    expect(withPending(view(), pending)[0].secondsSpent).toBe(24);
  });
});

describe("answers not saved yet", () => {
  it("keeps only the newest change to a question", () => {
    let pending: Pending = new Map();
    pending = queueChange(pending, change(0, 1, 2));
    pending = queueChange(pending, change(0, 3, 0));
    pending = queueChange(pending, change(0, 2, 1));
    expect(pending.get(0)).toEqual(change(0, 3, 0));
    expect(pending.size).toBe(1);
  });

  it("does not change the map it was given", () => {
    const first: Pending = new Map();
    const second = queueChange(first, change(1, 1));
    expect(first.size).toBe(0);
    expect(second.size).toBe(1);
  });

  it("numbers a change above the server's and the queue's", () => {
    const v = view();
    v.questions[1].seq = 7;
    expect(nextSeq(v, new Map())).toBe(8);
    expect(nextSeq(v, new Map([[2, change(2, 11)]]))).toBe(12);
  });

  it("sends the queue in question order", () => {
    let pending: Pending = new Map();
    pending = queueChange(pending, change(2, 1));
    pending = queueChange(pending, change(0, 2));
    expect(savePayload(pending).map((item) => item.position)).toEqual([0, 2]);
    expect(savePayload(new Map())).toEqual([]);
  });

  it("does not send the local in-flight marker to the server", () => {
    const inFlight = {
      ...change(0, 1, 1),
      inFlight: true,
    };
    expect(savePayload(new Map([[0, inFlight]]))[0]).not.toHaveProperty(
      "inFlight",
    );
  });

  it("forgets what was saved but keeps a change made during the call", () => {
    let pending: Pending = new Map();
    pending = queueChange(pending, change(0, 1));
    pending = queueChange(pending, change(1, 2));
    const sent = savePayload(pending);
    // Question 1 is changed again while the save is on its way.
    pending = queueChange(pending, change(1, 3, 3));
    const left = afterSave(pending, sent);
    expect(Array.from(left.keys())).toEqual([1]);
    expect(left.get(1)?.seq).toBe(3);
  });

  it("does not clear a newer operation that reused the same sequence", () => {
    const first = {
      ...change(0, 1, 1),
      operationId: "11111111-1111-4111-8111-111111111111",
    };
    const newer = {
      ...change(0, 2, 1),
      operationId: "22222222-2222-4222-8222-222222222222",
    };
    const pending: Pending = new Map([[0, newer]]);
    expect(
      afterSave(
        pending,
        [first],
        [
          {
            position: 0,
            seq: 1,
            operationId: first.operationId,
          },
        ],
      ).get(0),
    ).toEqual(newer);
  });

  it("keeps everything when the save failed (nothing is passed to afterSave)", () => {
    const pending = queueChange(new Map(), change(0, 1));
    expect(savePayload(pending)).toHaveLength(1);
  });

  it("keeps local unsent edits visible even when another client has a higher sequence", () => {
    const v = view();
    v.questions[0] = { ...v.questions[0], chosen: 2, seq: 5, revision: 2 };
    v.questions[1] = { ...v.questions[1], chosen: 3, seq: 5, revision: 2 };
    let pending: Pending = new Map();
    pending = queueChange(pending, {
      ...change(0, 6, 1),
      baseRevision: 2,
    });
    pending = queueChange(pending, {
      ...change(1, 4, 0),
      baseRevision: 1,
    });
    const shown = withPending(v, pending);
    expect(shown[0].chosen).toBe(1);
    expect(shown[1].chosen).toBe(0);
    expect(shown[2].chosen).toBeNull();
  });
});

describe("the save call", () => {
  it("reads the reply", () => {
    expect(parseSaveResult({ saved: true, status: "in_progress" })).toEqual({
      saved: true,
      status: "in_progress",
      accepted: [],
      conflicts: [],
    });
    expect(parseSaveResult({ saved: true })).toBeNull();
    expect(parseSaveResult("ok")).toBeNull();
  });

  it("says what to do next", () => {
    expect(nextStep({ saved: true, status: "in_progress" })).toBe("keep-going");
    expect(nextStep({ saved: false, status: "expired" })).toBe("fetch-result");
    expect(nextStep({ saved: false, status: "submitted" })).toBe(
      "fetch-result",
    );
    expect(nextStep(null)).toBe("retry");
  });

  it("parses canonical conflict answers without treating them as transport failures", () => {
    expect(
      parseSaveResult({
        saved: false,
        status: "in_progress",
        accepted: [],
        conflicts: [
          {
            position: 1,
            seq: 8,
            revision: 3,
            chosen: 2,
            number: null,
            flagged: true,
            secondsSpent: 25,
          },
        ],
      }),
    ).toMatchObject({
      saved: false,
      conflicts: [{ position: 1, revision: 3, chosen: 2 }],
    });
  });
});
