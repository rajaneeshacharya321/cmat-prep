import { describe, expect, it } from "vitest";

import { mockFormat, type MockFormat } from "./exam-settings";
import { buildMock } from "./mock-build";
import type { QuestionRecord } from "./question-schema";

const format: MockFormat = {
  ...mockFormat,
  sections: [{ id: "verbal", name: "Verbal", questions: 8 }],
};

// Only the fields the builder reads; these are not real questions.
const set = (id: string, size: number): QuestionRecord =>
  ({
    id,
    type: "passage_set",
    section: "verbal",
    status: "published",
    questions: Array.from({ length: size }, () => ({})),
  }) as unknown as QuestionRecord;

describe("a section filled with passage sets", () => {
  it("finds the sets that fit, whatever the shuffle puts first", () => {
    const pool = [set("a", 5), set("b", 4), set("c", 4)];
    for (let seed = 0; seed < 50; seed += 1) {
      const mock = buildMock(format, pool, seed, "2026-12-22");
      expect(mock.sections[0].recordIds.sort()).toEqual(["b", "c"]);
      expect(mock.complete).toBe(true);
    }
  });

  it("takes the fullest choice when none fits exactly", () => {
    const pool = [set("a", 3), set("b", 7)];
    const mock = buildMock(format, pool, 1, "2026-12-22");
    expect(mock.sections[0]).toMatchObject({ questions: 7, missing: 1 });
  });
});
