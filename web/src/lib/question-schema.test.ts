import { describe, expect, it } from "vitest";
import { mockFormat } from "./exam-settings";
import { goodChoice, goodNumeric, goodPassageSet } from "./question-fixtures";
import { QUESTION_SECTIONS, checkQuestionRecord } from "./question-schema";

function problemsOf(record: unknown): string[] {
  const result = checkQuestionRecord(record);
  return result.ok ? [] : result.problems;
}

const NO_METHOD = "explanation.method: a method of 1 to 5 steps is required";

describe("question schema v1 (T-023)", () => {
  it("accepts a sound choice draft, numeric draft and passage set", () => {
    expect(problemsOf(goodChoice())).toEqual([]);
    expect(problemsOf(goodNumeric())).toEqual([]);
    expect(problemsOf(goodPassageSet())).toEqual([]);
  });

  it("keeps its sections equal to the sections in exam_settings", () => {
    expect([...QUESTION_SECTIONS]).toEqual(
      mockFormat.sections.map((section) => section.id),
    );
  });

  it("rejects a choice or numeric record without a method", () => {
    for (const record of [goodChoice(), goodNumeric()]) {
      record.explanation.method = [];
      expect(problemsOf(record)).toContain(NO_METHOD);
    }
  });

  it("rejects a record that lacks a why_not for a wrong option", () => {
    const record = goodChoice();
    delete record.explanation.why_not.C;
    expect(problemsOf(record)).toContain(
      "explanation.why_not.C: explain why option C is wrong",
    );
  });

  it("rejects a why_not written for the correct answer", () => {
    const record = goodChoice();
    record.explanation.why_not.B = "Because.";
    expect(problemsOf(record)).toContain(
      "explanation.why_not.B: B is the correct answer, so it gets no why_not",
    );
  });

  it("rejects a bad answer, options out of order and repeated options", () => {
    const lost = goodChoice();
    lost.answer = "E";
    expect(problemsOf(lost).length).toBeGreaterThan(0);

    const swapped = goodChoice();
    swapped.options.reverse();
    expect(problemsOf(swapped)).toContain(
      "options: options must be A, B, C, D in that order",
    );

    const twice = goodChoice();
    twice.options[3].text = "20%";
    expect(problemsOf(twice)).toContain(
      "options: two options have the same text",
    );
  });

  it("rejects an unknown field, so a typo cannot hide a missing one", () => {
    const record = goodChoice();
    record.explaination = "typo";
    expect(problemsOf(record).join(" ")).toContain("explaination");
  });

  it("needs a named reviewer and date to be reviewed or published", () => {
    for (const status of ["expert_reviewed", "published"]) {
      const record = goodChoice();
      record.status = status;
      expect(problemsOf(record)).toContain(
        `reviewer: status ${status} needs a named human reviewer and the date they reviewed (D-018)`,
      );
      record.reviewer = "A. Reviewer";
      record.reviewed_on = "2027-01-15";
      expect(problemsOf(record)).toEqual([]);
    }
  });

  it("rejects a date that does not exist", () => {
    const record = goodChoice();
    record.reviewed_on = "2027-02-30";
    expect(problemsOf(record)).toContain(
      "reviewed_on: write a real date as YYYY-MM-DD",
    );
  });

  it("asks general awareness for valid_until and source_url", () => {
    const record = goodChoice();
    record.section = "general-awareness";
    const problems = problemsOf(record);
    expect(problems).toContain(
      "valid_until: general awareness needs valid_until",
    );
    expect(problems).toContain(
      "source_url: general awareness needs source_url",
    );
    record.valid_until = "2027-06-30";
    record.source_url = "https://example.org/source";
    expect(problemsOf(record)).toEqual([]);
  });

  it("asks a question that is not original for a source note", () => {
    const record = goodChoice();
    record.source = { kind: "adapted" };
    expect(problemsOf(record)).toContain(
      "source.note: source kind adapted needs a note that says where it comes from",
    );
    record.source.note = "Idea from a public textbook, rewritten.";
    expect(problemsOf(record)).toEqual([]);
  });

  it("rejects placeholder text", () => {
    const record = goodChoice();
    record.stem = "TODO write this question";
    expect(problemsOf(record).join(" ")).toContain(
      "placeholder text is not allowed",
    );
  });

  it("checks a passage set and the questions inside it", () => {
    const short = goodPassageSet();
    short.questions = short.questions.slice(0, 1);
    expect(problemsOf(short)).toContain(
      "questions: a passage set needs at least 2 questions",
    );

    const set = goodPassageSet();
    delete set.questions[1].explanation.why_not.C;
    expect(problemsOf(set)).toContain(
      "questions.1.explanation.why_not.C: explain why option C is wrong",
    );
  });

  it("rejects an unknown type", () => {
    expect(problemsOf({ type: "essay" })).toEqual([
      "type: must be single_choice, numeric or passage_set",
    ]);
  });
});
