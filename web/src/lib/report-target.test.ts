import { describe, expect, it } from "vitest";
import { findReportedQuestion, reportTargetHref } from "./report-target";

describe("report target", () => {
  it("encodes both parts of the editor link", () => {
    expect(reportTargetHref("sample test", "q/12?")).toBe(
      "/admin/tests?test=sample%20test&question=q%2F12%3F",
    );
  });

  it("finds only the requested question and omits answer data", () => {
    const target = findReportedQuestion(
      {
        questions: [
          {
            questionId: "q-1",
            section: "Quant",
            stem: "What is 2 + 2?",
            options: ["3", "4", "5", "6"],
            correct: 1,
            explanation: "Private answer key data",
          },
        ],
      },
      "q-1",
    );
    expect(target).toEqual({
      questionId: "q-1",
      section: "Quant",
      stem: "What is 2 + 2?",
      options: ["3", "4", "5", "6"],
    });
    expect(target).not.toHaveProperty("correct");
    expect(target).not.toHaveProperty("explanation");
  });

  it("returns null for a missing question or malformed test", () => {
    expect(findReportedQuestion({ questions: [] }, "q-1")).toBeNull();
    expect(
      findReportedQuestion({ questions: [{ questionId: "q-1" }] }, "q-1"),
    ).toBeNull();
    expect(findReportedQuestion(null, "q-1")).toBeNull();
  });
});
