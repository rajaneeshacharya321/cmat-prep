import { describe, expect, it } from "vitest";
import { computeContentStats, formatContentStats } from "./content-stats";
import { goodChoice, goodNumeric, goodPassageSet } from "./question-fixtures";

const TODAY = "2026-12-15";

const file = (path: string, value: unknown) => ({
  path,
  text: JSON.stringify(value),
});

const statsOf = (files: { path: string; text: string }[]) =>
  computeContentStats(files, TODAY);

/** The cells of the first line that starts with the given word. */
const cellsOf = (report: string, first: string) =>
  report
    .split("\n")
    .find((line) => line.startsWith(first))
    ?.trim()
    .split(/\s+/);

describe("computeContentStats", () => {
  it("is all zeros for an empty folder and offers the first ids", () => {
    expect(statsOf([])).toMatchObject({
      files: 0,
      records: 0,
      questions: 0,
      passageSets: 0,
      skipped: 0,
      reviewed: 0,
      byFolder: {},
      topics: [],
      expired: [],
      expiring: [],
      nextIds: { question: "QA-0001", set: "QS-0001" },
    });
  });

  it("counts a passage set once as a record and once for each question", () => {
    const stats = statsOf([
      file("a.json", goodChoice()),
      file("b.json", [goodNumeric(), goodPassageSet()]),
    ]);
    expect(stats.files).toBe(2);
    expect(stats.records).toBe(3);
    expect(stats.questions).toBe(4);
    expect(stats.passageSets).toBe(1);
    expect(stats.byType).toEqual({
      singleChoice: 1,
      numeric: 1,
      passageQuestions: 2,
    });
    expect(stats.bySection).toEqual({
      verbal: 2,
      quantitative: 2,
      logical: 0,
      "general-awareness": 0,
    });
    expect(stats.byStatus.draft).toBe(4);
    expect(stats.sectionStatus.verbal.draft).toBe(2);
    expect(stats.bySource.original).toBe(4);
    expect(stats.byLanguage).toEqual({ en: 4, ne: 0 });
  });

  it("counts difficulty for every question, also inside a passage set", () => {
    const hard = goodChoice();
    hard.difficulty = 5;
    const set = goodPassageSet();
    set.questions[1].difficulty = 4;
    const stats = statsOf([file("a.json", [hard, goodNumeric(), set])]);
    expect(stats.byDifficulty).toEqual({
      "1": 0,
      "2": 2,
      "3": 0,
      "4": 1,
      "5": 1,
    });
  });

  it("counts questions by the first folder under content/", () => {
    const stats = statsOf([
      file("drafts/a.json", goodChoice()),
      file("drafts/more/b.json", goodNumeric()),
      file("samples/c.json", goodPassageSet()),
      file("top.json", goodChoice()),
    ]);
    expect(stats.byFolder).toEqual({
      drafts: 2,
      samples: 2,
      "(top level)": 1,
    });
  });

  it("counts the questions that a named human has checked", () => {
    const reviewed = goodChoice();
    Object.assign(reviewed, {
      status: "expert_reviewed",
      reviewer: "Dr. Test",
      reviewed_on: "2026-12-01",
    });
    const published = goodPassageSet();
    Object.assign(published, {
      status: "published",
      reviewer: "Dr. Test",
      reviewed_on: "2026-12-02",
    });
    const stats = statsOf([
      file("a.json", [reviewed, published, goodNumeric()]),
    ]);
    expect(stats.reviewed).toBe(3);
    expect(stats.questions).toBe(4);
    expect(stats.byStatus).toMatchObject({
      draft: 1,
      expert_reviewed: 1,
      published: 2,
    });
  });

  it("leaves out records that fail and files that are not JSON", () => {
    const bad = goodChoice();
    bad.explanation.method = [];
    const stats = statsOf([
      { path: "broken.json", text: "{ nope" },
      file("list.json", [goodNumeric(), bad]),
      file("nothing.json", null),
    ]);
    expect(stats.skipped).toBe(3);
    expect(stats.records).toBe(1);
    expect(stats.questions).toBe(1);
  });

  it("reads a file that starts with a byte order mark", () => {
    const text = `\uFEFF${JSON.stringify(goodChoice())}`;
    expect(statsOf([{ path: "bom.json", text }]).questions).toBe(1);
  });

  it("offers ids above every id in use, also those of a broken record", () => {
    const broken = goodChoice();
    broken.id = "QA-9100";
    broken.explanation.method = [];
    const scratch = goodNumeric();
    scratch.id = "scratch-1";
    const stats = statsOf([
      file("a.json", [goodChoice(), goodPassageSet()]),
      file("b.json", broken),
      file("c.json", scratch),
    ]);
    expect(stats.nextIds).toEqual({ question: "QA-9101", set: "QS-9002" });
  });

  it("writes the next id with at least four digits", () => {
    const small = goodChoice();
    small.id = "QA-0007";
    const large = goodNumeric();
    large.id = "QA-12345";
    expect(statsOf([file("a.json", small)]).nextIds.question).toBe("QA-0008");
    expect(statsOf([file("a.json", [small, large])]).nextIds.question).toBe(
      "QA-12346",
    );
  });

  it("lists topics by section, the biggest first, with names trimmed", () => {
    const work = goodChoice();
    work.topic = "time-and-work";
    const padded = goodChoice();
    padded.topic = "percentages-profit-loss ";
    const plain = goodChoice();
    plain.topic = "percentages-profit-loss";
    const stats = statsOf([
      file("a.json", [work, padded, plain, goodPassageSet()]),
    ]);
    expect(stats.topics).toEqual([
      { section: "verbal", topic: "reading-comprehension", questions: 2 },
      {
        section: "quantitative",
        topic: "percentages-profit-loss",
        questions: 2,
      },
      { section: "quantitative", topic: "time-and-work", questions: 1 },
    ]);
  });

  it("keeps the same topic name apart in two sections", () => {
    const logical = goodChoice();
    logical.section = "logical";
    logical.topic = "series";
    const quantitative = goodChoice();
    quantitative.topic = "series";
    const stats = statsOf([file("a.json", [logical, quantitative])]);
    expect(stats.topics.map(({ section }) => section)).toEqual([
      "quantitative",
      "logical",
    ]);
  });

  it("lists records past valid_until, oldest first, but not retired ones or today", () => {
    const old = goodChoice();
    old.valid_until = "2026-10-01";
    const older = goodNumeric();
    older.valid_until = "2026-06-30";
    const retired = goodChoice();
    retired.valid_until = "2026-01-01";
    retired.status = "retired";
    const current = goodChoice();
    current.valid_until = TODAY;
    const stats = statsOf([
      file("a.json", [old, older]),
      file("b.json", [retired, current]),
    ]);
    expect(stats.expired).toEqual([
      { id: "QA-9002", path: "a.json [1]", validUntil: "2026-06-30" },
      { id: "QA-9001", path: "a.json [0]", validUntil: "2026-10-01" },
    ]);
  });
});

describe("formatContentStats", () => {
  it("prints an empty folder without a share and with the first ids", () => {
    const report = formatContentStats(statsOf([]));
    expect(report).toContain("content:stats (2026-12-15)");
    expect(report).toContain(
      "0 files, 0 records, 0 questions (0 passage sets)",
    );
    expect(report).toContain("0 of 0 questions");
    expect(report).not.toContain("%");
    expect(report).toContain("(none yet)");
    expect(report).toContain(
      "Next free ids: QA-0001 (question), QS-0001 (passage set)",
    );
  });

  it("prints the status table with a total row, then the other counts", () => {
    const report = formatContentStats(
      statsOf([
        file("a.json", [goodChoice(), goodNumeric(), goodPassageSet()]),
      ]),
    );
    expect(cellsOf(report, "status")).toEqual([
      "status",
      "verbal",
      "quantitative",
      "logical",
      "general-awareness",
      "total",
    ]);
    expect(cellsOf(report, "draft")).toEqual([
      "draft",
      "2",
      "2",
      "0",
      "0",
      "4",
    ]);
    expect(cellsOf(report, "total")).toEqual([
      "total",
      "2",
      "2",
      "0",
      "0",
      "4",
    ]);
    expect(report).toContain("Where: (top level) 4");
    expect(report).toContain("Difficulty, level 1 to 5: 0, 4, 0, 0, 0");
    expect(report).toContain("Type: single choice 1, numeric 1, passage 2");
    expect(report).toContain("Language: en 4, ne 0");
    expect(report).toContain("  verbal\n    reading-comprehension  2");
    expect(report).toContain(
      "Next free ids: QA-9005 (question), QS-9002 (passage set)",
    );
  });

  it("prints the share checked by a human", () => {
    const reviewed = goodChoice();
    Object.assign(reviewed, {
      status: "expert_reviewed",
      reviewer: "Dr. Test",
      reviewed_on: "2026-12-01",
    });
    const report = formatContentStats(
      statsOf([file("a.json", [reviewed, goodNumeric(), goodPassageSet()])]),
    );
    expect(report).toContain("1 of 4 questions (25%)");
  });

  it("says how many records were skipped and where to look", () => {
    const report = formatContentStats(
      statsOf([{ path: "broken.json", text: "{ nope" }]),
    );
    expect(report).toContain("1 records or files skipped");
    expect(report).toContain("npm run content:check");
  });

  it("lists what is past valid_until", () => {
    const old = goodNumeric();
    old.valid_until = "2026-06-30";
    const report = formatContentStats(statsOf([file("a.json", [old])]));
    expect(report).toContain("Past valid_until (1)");
    expect(report).toContain("QA-9002 in a.json [0]: valid until 2026-06-30");
  });
});
