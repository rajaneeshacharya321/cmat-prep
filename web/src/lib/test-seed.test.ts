import { describe, expect, it } from "vitest";
import { goodChoice, goodNumeric, goodPassageSet } from "./question-fixtures";
import { describeTest, planSeed, seedSql } from "./test-seed";

const TODAY = "2026-12-16";
const reviewed = { reviewer: "Dr. Reviewer", reviewed_on: "2026-12-01" };

function file(path: string, data: unknown) {
  return { path, text: JSON.stringify(data) };
}

function definition(overrides: Record<string, unknown> = {}) {
  return file("tests/mock-1.json", {
    slug: "mock-1",
    title: "Mock 1",
    duration_minutes: 90,
    marks_per_correct: 1,
    marks_lost_per_wrong: 0.25,
    published: false,
    questions: ["QA-9001", "QS-9001"],
    ...overrides,
  });
}

const content = () => [
  file("bank/a.json", goodChoice()),
  file("bank/set.json", goodPassageSet()),
  file("bank/n.json", goodNumeric()),
];

function ok(plan: ReturnType<typeof planSeed>) {
  if (!plan.ok) throw new Error(JSON.stringify(plan.problems));
  return plan;
}

function problemsOf(plan: ReturnType<typeof planSeed>) {
  if (plan.ok) throw new Error("expected problems");
  return plan.problems.map((problem) => problem.message).join("\n");
}

describe("planSeed", () => {
  it("builds the questions in order, with the right option and the passage", () => {
    const plan = ok(planSeed([definition()], content(), { today: TODAY }));
    const [test] = plan.tests;
    expect(test).toMatchObject({
      slug: "mock-1",
      durationMinutes: 90,
      marksPerCorrect: 1,
      marksLostPerWrong: 0.25,
      published: false,
    });
    expect(test.questions.map((q) => [q.position, q.questionId])).toEqual([
      [0, "QA-9001"],
      [1, "QA-9003"],
      [2, "QA-9004"],
    ]);
    expect(test.questions[0].options).toEqual(["20%", "25%", "50%", "80%"]);
    expect(test.questions[0].correct).toBe(1);
    expect(test.questions[1].stem).toContain("Hill towns depend on one road.");
    expect(test.questions[1].stem).toContain("Why do goods become scarce?");
    expect(test.questions[2].correct).toBe(1);
    expect(test.questions[1].section).toBe("verbal");
  });

  it("takes one question out of a passage set, with its passage", () => {
    const plan = ok(
      planSeed([definition({ questions: ["QA-9004"] })], content(), {
        today: TODAY,
      }),
    );
    expect(plan.tests[0].questions).toHaveLength(1);
    expect(plan.tests[0].questions[0].stem).toContain("Hill towns");
  });

  it("keeps a test unpublished while a question is not published, and says so", () => {
    const plan = ok(
      planSeed([definition({ published: true })], content(), { today: TODAY }),
    );
    expect(plan.tests[0].published).toBe(false);
    expect(plan.notes.join("\n")).toContain("left unpublished");
  });

  it("publishes only when every question is published", () => {
    const choice = { ...goodChoice(), status: "published", ...reviewed };
    const set = { ...goodPassageSet(), status: "published", ...reviewed };
    const plan = ok(
      planSeed(
        [definition({ published: true })],
        [file("a.json", choice), file("s.json", set)],
        { today: TODAY },
      ),
    );
    expect(plan.tests[0].published).toBe(true);
    expect(plan.notes).toEqual([]);
  });

  it("publishes unreviewed questions only with the dev switch, and says so", () => {
    const plan = ok(
      planSeed([definition({ published: true })], content(), {
        today: TODAY,
        devPublish: true,
      }),
    );
    expect(plan.tests[0].published).toBe(true);
    expect(plan.notes.join("\n")).toContain("DEV ONLY");
  });

  it("refuses to publish a general awareness question that is out of date", () => {
    const stale = {
      ...goodChoice(),
      status: "published",
      ...reviewed,
      section: "general-awareness",
      valid_until: "2026-06-01",
      source_url: "https://example.org/fact",
    };
    const plan = planSeed(
      [definition({ published: true, questions: ["QA-9001"] })],
      [file("a.json", stale)],
      { today: TODAY },
    );
    expect(problemsOf(plan)).toContain("out of date");
  });

  it("refuses what the tables cannot hold or what is wrong", () => {
    expect(
      problemsOf(
        planSeed([definition({ questions: ["QA-0404"] })], content(), {
          today: TODAY,
        }),
      ),
    ).toContain("no valid record");
    expect(
      problemsOf(
        planSeed(
          [definition({ questions: ["QA-9001", "QA-9001"] })],
          content(),
          {
            today: TODAY,
          },
        ),
      ),
    ).toContain("listed twice");
    expect(
      problemsOf(
        planSeed(
          [definition({ questions: ["QS-9001", "QA-9003"] })],
          content(),
          {
            today: TODAY,
          },
        ),
      ),
    ).toContain("QA-9003 is listed twice");
  });

  it("plans a numeric question with no options and an absolute tolerance", () => {
    const plan = ok(
      planSeed([definition({ questions: ["QA-9002"] })], content(), {
        today: TODAY,
      }),
    );
    expect(plan.tests[0].questions[0]).toMatchObject({
      questionId: "QA-9002",
      kind: "numeric",
      unit: "hours",
      options: [],
      correct: null,
      correctNumber: 2,
      tolerance: 0.01,
    });
  });

  it("refuses a numeric answer the tables cannot store", () => {
    const huge = { ...goodNumeric(), answer: 1e15 };
    expect(
      problemsOf(
        planSeed(
          [definition({ questions: ["QA-9002"] })],
          [file("n.json", huge)],
          { today: TODAY },
        ),
      ),
    ).toContain("cannot store");
    const longUnit = { ...goodNumeric(), unit: "u".repeat(41) };
    expect(
      problemsOf(
        planSeed(
          [definition({ questions: ["QA-9002"] })],
          [file("n.json", longUnit)],
          { today: TODAY },
        ),
      ),
    ).toContain("unit longer than");
  });
  it("refuses a retired question", () => {
    const retired = { ...goodChoice(), status: "retired" };
    expect(
      problemsOf(
        planSeed(
          [definition({ questions: ["QA-9001"] })],
          [file("a.json", retired)],
          { today: TODAY },
        ),
      ),
    ).toContain("retired");
  });

  it("refuses an id that two files both use", () => {
    const twice = [...content(), file("bank/copy.json", goodChoice())];
    expect(
      problemsOf(planSeed([definition()], twice, { today: TODAY })),
    ).toContain("used more than once");
  });

  it("checks the definition itself", () => {
    const bad = definition({ slug: "Mock 1", duration_minutes: 0, extra: 1 });
    const text = problemsOf(planSeed([bad], content(), { today: TODAY }));
    expect(text).toContain("slug");
    expect(text).toContain("duration_minutes");
    expect(
      problemsOf(
        planSeed([{ path: "tests/x.json", text: "{nope" }], content(), {
          today: TODAY,
        }),
      ),
    ).toContain("not valid JSON");
    expect(
      problemsOf(
        planSeed([definition(), definition()], content(), { today: TODAY }),
      ),
    ).toContain("already used");
    expect(problemsOf(planSeed([], content(), { today: TODAY }))).toContain(
      "no test definitions",
    );
  });

  it("describes a test in one line", () => {
    const plan = ok(planSeed([definition()], content(), { today: TODAY }));
    expect(describeTest(plan.tests[0])).toBe(
      "mock-1: 3 questions (quantitative 1, verbal 2), 90 min, +1 / -0.25, unpublished",
    );
  });
});

describe("seedSql", () => {
  it("doubles quotes so a stem cannot break out of its text", () => {
    const tricky = goodChoice();
    tricky.stem = "It's a 'quoted' $guard$ stem; drop table x; -- \\ नेपाल";
    const plan = ok(
      planSeed(
        [definition({ questions: ["QA-9001"] })],
        [file("a.json", tricky)],
        { today: TODAY },
      ),
    );
    const sql = seedSql(plan.tests[0]);
    expect(sql).toContain(
      "It''s a ''quoted'' $guard$ stem; drop table x; -- \\ नेपाल",
    );
    expect(sql.startsWith("-- Seed for test mock-1")).toBe(true);
    expect(sql).toContain("begin;");
    expect(sql.trimEnd().endsWith("commit;")).toBe(true);
  });
  it("writes a four-option test as before, and guards a numeric one", () => {
    const choiceOnly = ok(
      planSeed([definition({ questions: ["QA-9001"] })], content(), {
        today: TODAY,
      }),
    );
    expect(seedSql(choiceOnly.tests[0])).not.toContain("migration_missing");
    expect(seedSql(choiceOnly.tests[0])).not.toContain("correct_number");

    const withNumeric = ok(
      planSeed([definition({ questions: ["QA-9001", "QA-9002"] })], content(), {
        today: TODAY,
      }),
    );
    const sql = seedSql(withNumeric.tests[0]);
    expect(sql).toContain("migration_missing");
    expect(sql).toContain("20261219000000_numeric_questions.sql");
    expect(sql).toContain("correct_number");
    expect(sql).toContain("'numeric', 'hours'");
  });
});
