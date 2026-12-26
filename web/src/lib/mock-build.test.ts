import { describe, expect, it } from "vitest";
import type { MockFormat } from "./exam-settings";
import { mockFormat } from "./exam-settings";
import { buildMock } from "./mock-build";
import type { QuestionRecord } from "./question-schema";

const today = "2026-12-22";

const format: MockFormat = {
  ...mockFormat,
  sections: [
    { id: "verbal", name: "Verbal", questions: 3 },
    { id: "logical", name: "Logical", questions: 2 },
  ],
};

// Only the fields the builder reads; these are not real questions.
const record = (
  id: string,
  change: Record<string, unknown> = {},
): QuestionRecord =>
  ({
    id,
    type: "single_choice",
    section: "verbal",
    status: "published",
    ...change,
  }) as unknown as QuestionRecord;

describe("buildMock", () => {
  const pool = [
    ...["v1", "v2", "v3", "v4", "v5"].map((id) => record(id)),
    record("l1", { section: "logical" }),
    record("l2", { section: "logical" }),
  ];

  it("fills each section to its count", () => {
    const mock = buildMock(format, pool, 1, today);
    expect(mock.complete).toBe(true);
    expect(mock.sections.map((section) => section.questions)).toEqual([3, 2]);
    expect(new Set(mock.sections[0].recordIds).size).toBe(3);
  });

  it("fills the real format from a large enough pool", () => {
    const full = mockFormat.sections.flatMap((section) =>
      Array.from({ length: section.questions + 5 }, (_, index) =>
        record(`${section.id}-${index}`, { section: section.id }),
      ),
    );
    const mock = buildMock(mockFormat, full, 11, today);
    const ids = mock.sections.flatMap((section) => section.recordIds);
    expect(mock.complete).toBe(true);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.length).toBe(
      mockFormat.sections.reduce((sum, section) => sum + section.questions, 0),
    );
  });

  it("gives the same mock for the same seed, whatever the pool order", () => {
    expect(buildMock(format, [...pool].reverse(), 7, today)).toEqual(
      buildMock(format, pool, 7, today),
    );
  });

  it("leaves out drafts and expired records and says what is missing", () => {
    const mock = buildMock(
      format,
      [
        record("ok", { valid_until: today }),
        record("old", { valid_until: "2026-12-21" }),
        record("draft", { status: "draft" }),
      ],
      1,
      today,
    );
    expect(mock.complete).toBe(false);
    expect(mock.sections[0]).toMatchObject({ recordIds: ["ok"], missing: 2 });
    expect(mock.sections[1]).toMatchObject({ recordIds: [], missing: 2 });
  });

  it("never splits a passage set", () => {
    const set = record("set", { type: "passage_set", questions: [{}, {}] });
    const big = record("big", {
      type: "passage_set",
      section: "logical",
      questions: [{}, {}, {}],
    });
    const mock = buildMock(format, [set, record("v1"), big], 3, today);
    expect(mock.sections[0]).toMatchObject({ questions: 3, missing: 0 });
    expect(mock.sections[1]).toMatchObject({ recordIds: [], missing: 2 });
  });

  it("finds an exact whole-set combination after the first-fit choice leaves a gap", () => {
    const fourQuestions: MockFormat = {
      ...mockFormat,
      sections: [{ id: "verbal", name: "Verbal", questions: 4 }],
    };
    const pool = [
      record("set-3", {
        type: "passage_set",
        questions: [{}, {}, {}],
      }),
      record("set-2a", {
        type: "passage_set",
        questions: [{}, {}],
      }),
      record("set-2b", {
        type: "passage_set",
        questions: [{}, {}],
      }),
    ];

    // Seed 1 orders these 3, 2, 2: the first-fit pass takes 3 and leaves 1.
    // The fallback must discover that the two smaller whole sets fill 4.
    const mock = buildMock(fourQuestions, pool, 1, today);

    expect(mock.complete).toBe(true);
    expect(mock.sections).toEqual([
      {
        id: "verbal",
        recordIds: ["set-2a", "set-2b"],
        questions: 4,
        missing: 0,
      },
    ]);
  });
});
