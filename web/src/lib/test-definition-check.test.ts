import { describe, expect, it } from "vitest";
import { goodChoice } from "./question-fixtures";
import { checkTestDefinitions } from "./test-definition-check";

const TODAY = "2026-12-20";

function file(path: string, data: unknown) {
  return { path, text: JSON.stringify(data) };
}

function definition(
  overrides: Record<string, unknown> = {},
  path = "tests/mock-1.json",
) {
  return file(path, {
    slug: "mock-1",
    title: "Mock 1",
    duration_minutes: 90,
    marks_per_correct: 1,
    marks_lost_per_wrong: 0,
    published: false,
    questions: ["QA-9001"],
    ...overrides,
  });
}

const bank = () => [file("bank/a.json", goodChoice())];

function check(defs: ReturnType<typeof file>[], content = bank()) {
  return checkTestDefinitions(defs, content, TODAY);
}

function messages(report: ReturnType<typeof check>) {
  return report.problems.map((problem) => problem.message);
}

describe("checkTestDefinitions", () => {
  it("passes a good definition", () => {
    const report = check([definition()]);
    expect(report.problems).toEqual([]);
    expect(report.definitions).toBe(1);
    expect(report.tests.map((test) => test.slug)).toEqual(["mock-1"]);
  });

  it("is fine with no definitions at all", () => {
    expect(check([])).toEqual({
      definitions: 0,
      tests: [],
      problems: [],
      warnings: [],
    });
  });

  it("names the file and the field, and says how to fix a bad slug", () => {
    const report = check([definition({ slug: "Mock 1" })]);
    expect(report.problems).toHaveLength(1);
    expect(report.problems[0].path).toBe("tests/mock-1.json");
    expect(report.problems[0].message).toContain("slug:");
    expect(report.problems[0].message).toContain("Fix:");
  });

  it("refuses a question id that no record has", () => {
    const [message] = messages(check([definition({ questions: ["QA-0404"] })]));
    expect(message).toContain("QA-0404");
    expect(message).toContain("Fix: correct the id");
  });

  it("refuses a question listed twice", () => {
    const [message] = messages(
      check([definition({ questions: ["QA-9001", "QA-9001"] })]),
    );
    expect(message).toContain("listed twice");
    expect(message).toContain("Fix: list each question once");
  });

  it("refuses two tests with the same slug", () => {
    const report = check([
      definition(),
      definition({}, "tests/mock-copy.json"),
    ]);
    expect(messages(report).join("\n")).toContain("already used");
    expect(report.problems[0].path).toBe("tests/mock-copy.json");
  });

  it("refuses a retired question", () => {
    const retired = { ...goodChoice(), status: "retired" };
    const report = check([definition()], [file("bank/a.json", retired)]);
    expect(messages(report).join("\n")).toContain("retired");
  });

  it("refuses a file that is not JSON", () => {
    const report = check([{ path: "tests/bad.json", text: "{ nope" }]);
    expect(report.problems[0].message).toContain("not valid JSON");
    expect(report.problems[0].message).toContain("Fix:");
  });

  it("refuses an unknown key and lists the allowed ones", () => {
    const [message] = messages(check([definition({ pubished: true })]));
    expect(message).toContain("Fix: remove the extra key");
    expect(message).toContain("published");
  });

  it("refuses a duration outside the range", () => {
    const [message] = messages(check([definition({ duration_minutes: 0 })]));
    expect(message).toContain("duration_minutes");
  });

  it("gives every problem a Fix", () => {
    const report = check([
      definition({ slug: "BAD", duration_minutes: 9999, questions: ["nope"] }),
    ]);
    expect(report.problems.length).toBeGreaterThan(1);
    for (const message of messages(report)) expect(message).toContain("Fix:");
  });

  it("warns, not fails, when a published test holds unreviewed questions", () => {
    const report = check([definition({ published: true })]);
    expect(report.problems).toEqual([]);
    expect(report.warnings.join("\n")).toContain("left unpublished");
    expect(report.tests[0].published).toBe(false);
  });
});
