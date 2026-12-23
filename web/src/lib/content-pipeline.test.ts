import { describe, expect, it } from "vitest";
import type { ContentFile } from "./content-check";
import { checkContentFiles } from "./content-check";
import { importTemplateCsv, planImport } from "./content-import";
import { formatCsv, parseCsv } from "./csv";
import {
  applyBlind,
  applyReview,
  blindSheet,
  expertSheet,
  publish,
  readSheet,
  reviewQuestions,
  type Applied,
} from "./review-sheet";
import { planSeed, seedSql } from "./test-seed";

/** The template as an author would fill it: real ids and a finished self check. */
function filledTemplate(): string {
  const read = parseCsv(importTemplateCsv());
  if (!read.ok) throw new Error(read.message);
  const [header, ...rows] = read.rows;
  const at = (name: string) => header.indexOf(name);
  rows.forEach((row, index) => {
    row[at("id")] = `QA-900${index + 1}`;
    if (row[at("set_id")]) row[at("set_id")] = "QS-9001";
    if (row[at("status")]) row[at("status")] = "self_checked";
  });
  return formatCsv([header, ...rows]);
}

/** Writes a step's changed files back, and checks that all of it moved. */
function after(files: ContentFile[], step: Applied): ContentFile[] {
  expect(step.held).toEqual([]);
  expect(step.reviewed).toHaveLength(3);
  return files.map(
    (file) => step.files.find(({ path }) => path === file.path) ?? file,
  );
}

describe("a question from the spreadsheet to the seed SQL", () => {
  it("passes every step in order", () => {
    const imported = planImport(filledTemplate(), []);
    if (!imported.ok) throw new Error(imported.problems[0].message);
    let files = imported.files;

    const questions = () => reviewQuestions(files);
    const keys = questions().map((q) => String(q.answer));
    let next = 0;
    const solved = blindSheet(questions()).replace(
      /^Answer:$/gm,
      () => `Answer: ${keys[next++]}`,
    );
    files = after(
      files,
      applyBlind(files, readSheet(solved, "Answer"), "Solver"),
    );

    const judged = expertSheet(questions()).replace(
      /^Verdict:$/gm,
      "Verdict: ok",
    );
    files = after(
      files,
      applyReview(
        files,
        readSheet(judged, "Verdict"),
        "Sita Sharma",
        "2027-01-05",
      ),
    );
    files = after(files, publish(files, "all", "2027-01-05"));
    expect(checkContentFiles(files).problems).toEqual([]);

    const definition = {
      slug: "e2e",
      title: "E2E",
      duration_minutes: 10,
      marks_per_correct: 1,
      published: true,
      questions: ["QA-9001", "QA-9002", "QS-9001"],
    };
    const plan = planSeed(
      [{ path: "tests/e2e.json", text: JSON.stringify(definition) }],
      files,
      { today: "2027-01-05" },
    );
    if (!plan.ok) throw new Error(plan.problems[0].message);
    expect(plan.notes).toEqual([]);
    expect(plan.tests[0].published).toBe(true);
    expect(plan.tests[0].questions).toHaveLength(4);
    expect(seedSql(plan.tests[0])).toContain("insert into public.answer_keys");
  });
});
