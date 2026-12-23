import { describe, expect, it } from "vitest";

import { parseAttempt, paperId, type Attempt } from "./attempt";
import { hasWork, pressSwitch } from "./view-switch";

describe("hasWork", () => {
  it("is false for a blank sheet, even if questions were seen", () => {
    expect(hasWork([null, null], [false, false])).toBe(false);
  });
  it("is true for one answer, including answer 0", () => {
    expect(hasWork([null, 0], [false, false])).toBe(true);
    expect(hasWork([2, null], [false, false])).toBe(true);
  });
  it("is true for a flag alone, so a mark is not lost silently", () => {
    expect(hasWork([null, null], [false, true])).toBe(true);
  });
});

describe("pressSwitch", () => {
  it("switches at once when there is no work to lose", () => {
    expect(pressSwitch({ exam: false, asking: false }, false)).toEqual({
      kind: "switch",
      next: { exam: true, asking: false },
    });
    expect(pressSwitch({ exam: true, asking: false }, false)).toEqual({
      kind: "switch",
      next: { exam: false, asking: false },
    });
  });

  it("asks first with work, changing nothing yet", () => {
    expect(pressSwitch({ exam: false, asking: false }, true)).toEqual({
      kind: "ask",
      next: { exam: false, asking: true },
    });
  });

  it("switches on the second press and clears the question", () => {
    expect(pressSwitch({ exam: false, asking: true }, true)).toEqual({
      kind: "switch",
      next: { exam: true, asking: false },
    });
  });

  it("goes both ways, back and forth", () => {
    let state = { exam: false, asking: false };
    for (const want of [true, false, true]) {
      const step = pressSwitch(state, false);
      expect(step.kind).toBe("switch");
      state = step.next;
      expect(state.exam).toBe(want);
    }
  });
});

describe("the view stays with the saved attempt, a new attempt starts blank", () => {
  const prompts = ["q1", "q2", "q3"];
  const paper = paperId(prompts);
  const saved = (exam: boolean): Attempt => ({
    paper,
    left: 100,
    index: 1,
    exam,
    answers: [0, null, 2],
    flags: [false, true, false],
    seen: [true, true, false],
  });

  it("an Exam view attempt comes back as Exam view", () => {
    const back = parseAttempt(JSON.stringify(saved(true)), paper, 3);
    expect(back?.exam).toBe(true);
    expect(back?.answers).toEqual([0, null, 2]);
  });

  it("the same questions give the same paper id in either view", () => {
    expect(paperId(prompts)).toBe(paperId([...prompts]));
    const a = parseAttempt(JSON.stringify(saved(false)), paper, 3);
    const b = parseAttempt(JSON.stringify(saved(true)), paper, 3);
    expect(a?.paper).toBe(b?.paper);
  });

  it("a switched, restarted attempt has no answers, flags or marks", () => {
    const blank: Attempt = {
      ...saved(true),
      left: 3600,
      index: 0,
      answers: [null, null, null],
      flags: [false, false, false],
      seen: [false, false, false],
    };
    expect(hasWork(blank.answers, blank.flags)).toBe(false);
  });
});
