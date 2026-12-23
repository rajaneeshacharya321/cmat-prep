import { describe, expect, it } from "vitest";
import { computeContentStats, formatContentStats } from "./content-stats";

describe("content stats", () => {
  it("counts the ids of a file that is not valid JSON as taken", () => {
    const stats = computeContentStats(
      [
        {
          path: "drafts/broken.json",
          text: '[{"id": "QA-0041"}, {"id":"QS-0007", "questions": [{"id": "QA-0042"}]},]',
        },
      ],
      "2026-12-23",
    );
    expect(stats.skipped).toBe(1);
    expect(stats.nextIds).toEqual({ question: "QA-0043", set: "QS-0008" });
  });

  it("does not show 100% while a question is still unreviewed", () => {
    const stats = computeContentStats([], "2026-12-23");
    stats.questions = 200;
    stats.reviewed = 199;
    expect(formatContentStats(stats)).toContain("199 of 200 questions (99%)");
  });
});
