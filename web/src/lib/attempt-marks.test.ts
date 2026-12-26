import { describe, expect, it } from "vitest";

import { markedQuestions, markOf } from "./attempt-marks";
import type { AttemptQuestion, AttemptView } from "./attempt-run";

function question(
  position: number,
  extra: Partial<AttemptQuestion> = {},
): AttemptQuestion {
  return {
    position,
    section: "A",
    stem: "Q",
    options: ["1", "2", "3", "4"],
    chosen: null,
    flagged: false,
    seq: 0,
    correct: 0,
    ...extra,
    revision: extra.revision ?? 0,
  };
}

function view(
  questions: AttemptQuestion[],
  status: AttemptView["status"] = "submitted",
): AttemptView {
  return {
    id: "a",
    test: "t",
    title: "T",
    status,
    startedAt: "",
    endsAt: "",
    serverNow: "",
    timingTracked: false,
    currentPosition: 0,
    positionRevision: 0,
    questions,
    result: null,
  };
}

describe("markOf", () => {
  it("marks a four-option question", () => {
    expect(markOf(question(0, { chosen: 0 }))).toBe("right");
    expect(markOf(question(0, { chosen: 2 }))).toBe("wrong");
    expect(markOf(question(0))).toBe("blank");
  });

  it("marks a numeric question with its tolerance", () => {
    const q: Partial<AttemptQuestion> = {
      kind: "numeric",
      options: [],
      correct: null,
      correctNumber: 7.2,
      tolerance: 0.01,
    };
    expect(markOf(question(0, { ...q, number: 7.21 }))).toBe("right");
    expect(markOf(question(0, { ...q, number: 7.19 }))).toBe("right");
    expect(markOf(question(0, { ...q, number: 7.22 }))).toBe("wrong");
    expect(markOf(question(0, { ...q, number: null }))).toBe("blank");
  });

  it("says nothing without a key", () => {
    expect(markOf(question(0, { correct: undefined }))).toBeNull();
  });
});

describe("markedQuestions", () => {
  it("lists questions in paper order", () => {
    const marked = markedQuestions(
      view([question(1), question(0, { chosen: 0, flagged: true })]),
    );
    expect(marked).toEqual([
      { position: 0, section: "A", outcome: "right", flagged: true },
      { position: 1, section: "A", outcome: "blank", flagged: false },
    ]);
  });

  it("is null while open or when a key is missing", () => {
    expect(markedQuestions(view([question(0)], "in_progress"))).toBeNull();
    expect(
      markedQuestions(view([question(0, { correct: null })], "expired")),
    ).toBeNull();
  });
});
