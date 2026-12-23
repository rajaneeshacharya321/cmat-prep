import { describe, expect, it } from "vitest";
import { checkContentFiles } from "./content-check";
import { nepalToday, planSeed } from "./test-seed";

const numeric = (id: string, stem: string) => ({
  id,
  type: "numeric",
  section: "quantitative",
  topic: "numbers",
  language: "en",
  source: { kind: "original" },
  status: "draft",
  author: "test",
  reviewer: null,
  reviewed_on: null,
  difficulty: 1,
  target_time_sec: 30,
  stem,
  answer: 1,
  tolerance: 0,
  explanation: { answer_line: "one", method: ["count"] },
});

const file = (data: unknown) => ({
  path: "q.json",
  text: JSON.stringify(data),
});

const repeats = (first: string, second: string) =>
  checkContentFiles([
    file([numeric("QA-0001", first), numeric("QA-0002", second)]),
  ]).problems.length;

describe("repeated questions", () => {
  it.each([
    ["What is 5!", "What is 5"],
    ["Double 1.5", "Double 1:5"],
    ["Double .5", "Double 5"],
    ["Halve 1,5", "Halve 1.5"],
  ])("keeps %s apart from %s", (first, second) => {
    expect(repeats(first, second)).toBe(0);
  });

  it("still ignores case, spacing and sentence punctuation", () => {
    expect(repeats("What is 2 + 2?", "what is  2 + 2.")).toBe(1);
    expect(repeats("Add: 2, then 3.", "add 2 then 3")).toBe(1);
  });
});

describe("test seeding", () => {
  it("takes today from Nepal's clock, not UTC", () => {
    expect(nepalToday(new Date("2026-12-21T18:14:59Z"))).toBe("2026-12-21");
    expect(nepalToday(new Date("2026-12-21T18:15:00Z"))).toBe("2026-12-22");
  });

  it("refuses a title the database cannot store", () => {
    const definition = {
      slug: "mock-1",
      title: "Mock\u0000 1",
      duration_minutes: 90,
      marks_per_correct: 1,
      questions: ["QA-0001"],
    };
    const plan = planSeed(
      [file(definition)],
      [file(numeric("QA-0001", "Count to one"))],
      { today: "2026-12-22" },
    );
    expect(plan.ok).toBe(false);
  });
});
