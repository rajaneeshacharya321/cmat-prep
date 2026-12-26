import { describe, expect, it } from "vitest";
import type { ContentFile } from "./content-check";
import { readSheet, reviewQuestions } from "./review-sheet";
import {
  applySecondReview,
  parseSecondReviewRegister,
  secondReviewSheet,
  secondReviewSummary,
  serializeSecondReviewRegister,
  type SecondReviewEntry,
} from "./second-review";

const base = {
  id: "QA-0001",
  type: "single_choice",
  section: "quantitative",
  topic: "percentages",
  language: "en",
  source: { kind: "original" },
  status: "published",
  author: "Question Author",
  reviewer: "First Reviewer",
  reviewed_on: "2026-12-20",
  difficulty: 2,
  target_time_sec: 45,
  stem: "What is 20% of 50?",
  options: [
    { key: "A", text: "5" },
    { key: "B", text: "10" },
    { key: "C", text: "15" },
    { key: "D", text: "20" },
  ],
  answer: "B",
  explanation: {
    answer_line: "10 is 20% of 50.",
    method: ["0.2 × 50 = 10."],
    why_not: {
      A: "This is 10% of 50.",
      C: "This is 30% of 50.",
      D: "This is 40% of 50.",
    },
  },
};
const file = (data: object): ContentFile => ({
  path: "question.json",
  text: JSON.stringify(data),
});
const questions = (data: object = base) => reviewQuestions([file(data)]);
const sheet = secondReviewSheet(questions());
const blocks = (text: string, verdicts: string[], notes: string[] = []) => {
  let verdictIndex = 0;
  let noteIndex = 0;
  const filled = text
    .replace(/^Verdict:$/gm, () => `Verdict: ${verdicts[verdictIndex++] ?? ""}`)
    .replace(/^Note:$/gm, () => `Note: ${notes[noteIndex++] ?? ""}`);
  return readSheet(filled, "Verdict");
};

describe("secondReviewSheet", () => {
  it("includes only published questions and shows the version hash and first review context", () => {
    const result = secondReviewSheet(questions({ ...base, status: "draft" }));
    expect(result).not.toContain("## QA-");
    expect(sheet).toContain("## QA-0001");
    expect(sheet).toContain("First expert reviewer: First Reviewer");
    expect(sheet).toContain("**Key: B**");
    expect(sheet).toContain("Verdict:");
  });
});

describe("applySecondReview", () => {
  it("records PASS without changing the question record", () => {
    const result = applySecondReview(
      questions(),
      blocks(sheet, ["PASS."]),
      "Second Reviewer",
      "2026-12-24",
      [],
    );
    expect(result.reviewed).toEqual(["QA-0001"]);
    expect(result.held).toEqual([]);
    expect(result.entries[0]).toMatchObject({
      id: "QA-0001",
      reviewer: "Second Reviewer",
      reviewed_on: "2026-12-24",
      result: "pass",
    });
    expect(JSON.parse(file(base).text)).toMatchObject({
      status: "published",
      reviewer: "First Reviewer",
    });
  });

  it("allows a reviewer to leave a question blank", () => {
    const result = applySecondReview(
      questions(),
      blocks(sheet, [""]),
      "Second Reviewer",
      "2026-12-24",
      [],
    );
    expect(result.entries).toEqual([]);
    expect(result.held).toEqual([]);
  });

  it("requires a named human and rejects AI reviewer names and invalid dates", () => {
    expect(() =>
      applySecondReview(questions(), [], "ChatGPT GPT-6", "2026-12-24", []),
    ).toThrow("named human");
    expect(() =>
      applySecondReview(questions(), [], "Second Reviewer", "2026-02-30", []),
    ).toThrow("real date");
  });

  it("rejects the author and first expert reviewer", () => {
    const author = applySecondReview(
      questions(),
      blocks(sheet, ["PASS"]),
      "Question Author",
      "2026-12-24",
      [],
    );
    const first = applySecondReview(
      questions(),
      blocks(sheet, ["PASS"]),
      "First Reviewer",
      "2026-12-24",
      [],
    );
    expect(author.held[0].reason).toContain("author");
    expect(first.held[0].reason).toContain("first expert reviewer");
  });

  it("rejects non-published questions and stale sheet hashes", () => {
    const draft = applySecondReview(
      questions({ ...base, status: "blind_solved" }),
      blocks(sheet, ["PASS"]),
      "Second Reviewer",
      "2026-12-24",
      [],
    );
    const changed = questions({ ...base, stem: "What is 25% of 50?" });
    const stale = applySecondReview(
      changed,
      blocks(sheet, ["PASS"]),
      "Second Reviewer",
      "2026-12-24",
      [],
    );
    expect(draft.held[0].reason).toContain("not published");
    expect(stale.held[0].reason).toContain("changed since");
  });

  it("rejects duplicate blocks, duplicate version reviews and FIX/DROP without notes", () => {
    const duplicateBlocks = [
      ...blocks(sheet, ["PASS"]),
      ...blocks(sheet, ["PASS"]),
    ];
    const duplicate = applySecondReview(
      questions(),
      duplicateBlocks,
      "Second Reviewer",
      "2026-12-24",
      [],
    );
    const existing: SecondReviewEntry[] = [
      {
        id: "QA-0001",
        print: questions()[0].print,
        reviewer: "Another Reviewer",
        reviewed_on: "2026-12-21",
        result: "pass",
      },
    ];
    const repeated = applySecondReview(
      questions(),
      blocks(sheet, ["PASS"]),
      "Second Reviewer",
      "2026-12-24",
      existing,
    );
    const fix = applySecondReview(
      questions(),
      blocks(sheet, ["FIX"]),
      "Second Reviewer",
      "2026-12-24",
      [],
    );
    expect(duplicate.held[0].reason).toContain("duplicated");
    expect(repeated.held[0].reason).toContain(
      "already has a second-review record",
    );
    expect(fix.held[0].reason).toContain("FIX needs a note");
  });

  it("records FIX and DROP with notes", () => {
    const fix = applySecondReview(
      questions(),
      blocks(sheet, ["FIX"], ["Clarify the unit."]),
      "Second Reviewer",
      "2026-12-24",
      [],
    );
    const drop = applySecondReview(
      questions(),
      blocks(sheet, ["DROP"], ["The question is ambiguous."]),
      "Second Reviewer",
      "2026-12-24",
      [],
    );
    expect(fix.entries[0]).toMatchObject({
      result: "fix",
      note: "Clarify the unit.",
    });
    expect(drop.entries[0]).toMatchObject({
      result: "drop",
      note: "The question is ambiguous.",
    });
  });
});

describe("second-review register and coverage", () => {
  it("round-trips JSONL entries and refuses malformed lines", () => {
    const entries: SecondReviewEntry[] = [
      {
        id: "QA-0001",
        print: "abcdef1234",
        reviewer: "Second Reviewer",
        reviewed_on: "2026-12-24",
        result: "pass",
      },
    ];
    expect(
      parseSecondReviewRegister(serializeSecondReviewRegister(entries)),
    ).toEqual(entries);
    expect(() => parseSecondReviewRegister("{broken")).toThrow("not JSON");
    expect(() =>
      parseSecondReviewRegister(
        JSON.stringify({ ...entries[0], result: "fix" }),
      ),
    ).toThrow("invalid");
  });

  it("does not call zero published questions complete", () => {
    expect(
      secondReviewSummary(
        questions({ ...base, status: "expert_reviewed" }),
        [],
      ),
    ).toEqual({
      published: 0,
      passed: 0,
      gaps: [],
      stale: [],
      complete: false,
    });
  });

  it("reports missing, passed and stale published-version reviews", () => {
    const current = questions();
    const noReview = secondReviewSummary(current, []);
    const entry: SecondReviewEntry = {
      id: "QA-0001",
      print: current[0].print,
      reviewer: "Second Reviewer",
      reviewed_on: "2026-12-24",
      result: "pass",
    };
    const passed = secondReviewSummary(current, [entry]);
    const stale = secondReviewSummary(current, [
      { ...entry, print: "0000000000" },
    ]);
    const duplicate = secondReviewSummary(current, [entry, entry]);
    expect(noReview).toMatchObject({
      published: 1,
      passed: 0,
      gaps: ["QA-0001"],
      complete: false,
    });
    expect(passed).toMatchObject({
      published: 1,
      passed: 1,
      gaps: [],
      complete: true,
    });
    expect(stale).toMatchObject({
      published: 1,
      passed: 0,
      stale: ["QA-0001"],
      complete: false,
    });
    expect(duplicate).toMatchObject({
      published: 1,
      passed: 0,
      stale: ["QA-0001"],
      complete: false,
    });
  });
});
