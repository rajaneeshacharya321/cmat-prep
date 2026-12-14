import { describe, expect, it } from "vitest";
import {
  describeMockFormat,
  mockFormat,
  totalMarks,
  totalQuestions,
  validateMockFormat,
  type MockFormat,
} from "./exam-settings";

describe("mock format record (D-003, D-020)", () => {
  it("is the format approved in D-020", () => {
    expect(mockFormat.durationMinutes).toBe(90);
    expect(mockFormat.sections.map((section) => section.questions)).toEqual([
      25, 25, 25, 25,
    ]);
    expect(mockFormat.marksLostPerWrong).toBe(0);
    expect(mockFormat.status).toBe("reported");
  });

  it("computes its counts from the sections instead of storing them", () => {
    expect(totalQuestions(mockFormat)).toBe(100);
    expect(totalMarks(mockFormat)).toBe(100);
    const shorter: MockFormat = {
      ...mockFormat,
      sections: mockFormat.sections.slice(0, 3),
    };
    expect(totalQuestions(shorter)).toBe(75);
  });

  it("passes its own validator", () => {
    expect(validateMockFormat(mockFormat)).toEqual([]);
  });

  it("rejects a format that is not verified and has no label", () => {
    const problems = validateMockFormat({ ...mockFormat, label: null });
    expect(problems).toContain(
      "a format that is not verified needs its label (D-020)",
    );
  });

  it("rejects bad numbers, duplicate section ids and a bad date", () => {
    const [first] = mockFormat.sections;
    const broken: MockFormat = {
      ...mockFormat,
      durationMinutes: 0,
      sections: [first, { ...first, questions: -1 }],
      checkedOn: "12 Dec 2026",
    };
    const problems = validateMockFormat(broken);
    expect(problems).toContain("section ids must be unique");
    expect(problems).toContain(
      "duration must be a whole number of minutes above 0",
    );
    expect(problems).toContain(
      "section verbal: questions must be a whole number above 0",
    );
    expect(problems).toContain("checkedOn must be a date written YYYY-MM-DD");
  });

  it("builds page text from the record, so one change reaches every place", () => {
    const text = describeMockFormat(mockFormat);
    expect(text.headline).toBe("100 questions in 90 minutes");
    expect(text.sections).toEqual([
      "Verbal Ability: 25 questions",
      "Quantitative Ability: 25 questions",
      "Logical Reasoning: 25 questions",
      "General Awareness: 25 questions",
    ]);
    const longer: MockFormat = { ...mockFormat, durationMinutes: 120 };
    expect(describeMockFormat(longer).headline).toBe(
      "100 questions in 120 minutes",
    );
  });

  it("shows the label until the format is verified", () => {
    expect(describeMockFormat(mockFormat).notice).toBe(
      "Reported, not confirmed by TU",
    );
    const verified: MockFormat = {
      ...mockFormat,
      status: "verified",
      label: null,
    };
    expect(describeMockFormat(verified).notice).toBeNull();
  });

  it("says plainly whether wrong answers cost marks", () => {
    expect(describeMockFormat(mockFormat).marking).toBe("No negative marking");
    const quarter: MockFormat = { ...mockFormat, marksLostPerWrong: 0.25 };
    expect(describeMockFormat(quarter).marking).toBe(
      "Each wrong answer loses 0.25 marks",
    );
    const one: MockFormat = { ...mockFormat, marksLostPerWrong: 1 };
    expect(describeMockFormat(one).marking).toBe(
      "Each wrong answer loses 1 mark",
    );
  });
});
