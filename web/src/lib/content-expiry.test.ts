import { describe, expect, it } from "vitest";
import { computeContentStats, formatContentStats } from "./content-stats";
import { planSeed } from "./test-seed";

const TODAY = "2027-01-01";

function question(n: number, validUntil?: string) {
  return {
    id: `QA-900${n}`,
    type: "single_choice",
    section: "quantitative",
    topic: "percentages",
    language: "en",
    source: { kind: "original" },
    status: "published",
    author: "test",
    reviewer: "Sita Sharma",
    reviewed_on: "2026-12-01",
    ...(validUntil ? { valid_until: validUntil } : {}),
    difficulty: 2,
    target_time_sec: 60,
    stem: `Question ${n}?`,
    options: ["1", "2", "3", "4"].map((text, i) => ({ key: "ABCD"[i], text })),
    answer: "A",
    explanation: {
      answer_line: "One.",
      method: ["Count."],
      why_not: { B: "two", C: "three", D: "four" },
    },
  };
}

const files = [
  {
    path: "q.json",
    text: JSON.stringify([
      question(1, "2027-04-01"),
      question(2, "2027-04-02"),
      question(3, TODAY),
      question(4, "2026-12-31"),
      question(5),
    ]),
  },
];

const seed = (ids: string[], published: boolean) => {
  const definition = {
    slug: "mock-1",
    title: "Mock 1",
    duration_minutes: 90,
    marks_per_correct: 1,
    published,
    questions: ids,
  };
  const plan = planSeed(
    [{ path: "tests/mock-1.json", text: JSON.stringify(definition) }],
    files,
    { today: TODAY },
  );
  if (!plan.ok) throw new Error(plan.problems[0].message);
  return plan.notes;
};

describe("expiry", () => {
  it("splits past dates from those in the next 90 days", () => {
    const stats = computeContentStats(files, TODAY);
    expect(stats.expired.map(({ id }) => id)).toEqual(["QA-9004"]);
    expect(stats.expiring.map(({ id }) => id)).toEqual(["QA-9003", "QA-9001"]);
    expect(formatContentStats(stats)).toContain("Expiring within 90 days (2)");
  });

  it("tells when a published test has to be seeded again", () => {
    expect(seed(["QA-9002", "QA-9001", "QA-9005"], true)).toEqual([
      expect.stringContaining("the first after 2027-04-01"),
    ]);
    expect(seed(["QA-9005"], true)).toEqual([]);
    expect(seed(["QA-9001"], false)).toEqual([]);
  });
});
