import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  formatImportProblem,
  IMPORT_COLUMNS,
  importTemplateCsv,
  planImport,
} from "./content-import";
import { formatCsv, parseCsv } from "./csv";
import { goodChoice, goodNumeric, goodPassageSet } from "./question-fixtures";

type Row = Record<string, string>;
type Existing = { path: string; text: string }[];
type FixtureQuestion = {
  id: string;
  difficulty: number;
  target_time_sec: number;
  stem: string;
  options: { text: string }[];
  answer: string;
  explanation: {
    answer_line: string;
    method: string[];
    why_not: Record<string, string>;
  };
};

/** CSV text for the rows; a cell a row does not name stays empty. */
const csv = (rows: Row[]) =>
  formatCsv([
    [...IMPORT_COLUMNS],
    ...rows.map((row) => IMPORT_COLUMNS.map((column) => row[column] ?? "")),
  ]);

function optionCells(
  options: { text: string }[],
  whyNot: Record<string, string>,
): Row {
  const cells: Row = {};
  ["a", "b", "c", "d"].forEach((letter, index) => {
    cells[`option_${letter}`] = options[index].text;
    cells[`why_not_${letter}`] = whyNot[letter.toUpperCase()] ?? "";
  });
  return cells;
}

const choiceRow = (overrides: Row = {}): Row => {
  const record = goodChoice();
  return {
    id: record.id,
    section: record.section,
    topic: record.topic,
    difficulty: String(record.difficulty),
    target_time_sec: String(record.target_time_sec),
    stem: record.stem,
    ...optionCells(record.options, record.explanation.why_not),
    answer: record.answer,
    answer_line: record.explanation.answer_line,
    method: record.explanation.method.join("\n"),
    language: record.language,
    source_kind: record.source.kind,
    status: record.status,
    author: record.author,
    ...overrides,
  };
};

const numericRow = (overrides: Row = {}): Row => {
  const record = goodNumeric();
  return {
    id: record.id,
    type: "numeric",
    section: record.section,
    topic: record.topic,
    difficulty: String(record.difficulty),
    target_time_sec: String(record.target_time_sec),
    stem: record.stem,
    answer: String(record.answer),
    tolerance: String(record.tolerance),
    unit: record.unit,
    answer_line: record.explanation.answer_line,
    method: record.explanation.method.join("\n"),
    language: record.language,
    source_kind: record.source.kind,
    status: record.status,
    author: record.author,
    ...overrides,
  };
};

/** The passage set fixture as two rows: the shared fields sit on the first row only. */
const setRows = (): Row[] => {
  const set = goodPassageSet();
  const questions: FixtureQuestion[] = set.questions;
  return questions.map((question, index) => ({
    set_id: set.id,
    ...(index === 0
      ? {
          section: set.section,
          topic: set.topic,
          language: set.language,
          source_kind: set.source.kind,
          status: set.status,
          author: set.author,
          passage: set.passage,
        }
      : {}),
    id: question.id,
    difficulty: String(question.difficulty),
    target_time_sec: String(question.target_time_sec),
    stem: question.stem,
    ...optionCells(question.options, question.explanation.why_not),
    answer: question.answer,
    answer_line: question.explanation.answer_line,
    method: question.explanation.method.join("\n"),
  }));
};

function filesOf(text: string, existing: Existing = []) {
  const plan = planImport(text, existing);
  if (!plan.ok) {
    throw new Error(plan.problems.map(formatImportProblem).join("\n"));
  }
  return plan;
}

function problemsOf(text: string, existing: Existing = []) {
  const plan = planImport(text, existing);
  if (plan.ok) throw new Error("expected problems, but the import passed");
  return plan.problems;
}

const recordsOf = (text: string) =>
  filesOf(text).files.map((file) => JSON.parse(file.text));

describe("importing a spreadsheet", () => {
  it("turns a single choice row into the record the schema expects", () => {
    const plan = filesOf(csv([choiceRow()]));
    expect(plan.files.map((file) => file.path)).toEqual([
      "drafts/QA-9001.json",
    ]);
    expect(JSON.parse(plan.files[0].text)).toEqual(goodChoice());
    expect(plan.files[0].text.endsWith("}\n")).toBe(true);
    expect(plan.summary).toEqual({
      rows: 1,
      files: 1,
      singleChoice: 1,
      numeric: 0,
      passageSets: 0,
      questions: 1,
    });
  });

  it("turns a numeric row into a numeric record", () => {
    expect(recordsOf(csv([numericRow()]))).toEqual([goodNumeric()]);
  });

  it("turns rows that share a set_id into one passage set", () => {
    const plan = filesOf(csv(setRows()));
    expect(plan.files.map((file) => file.path)).toEqual([
      "drafts/QS-9001.json",
    ]);
    expect(JSON.parse(plan.files[0].text)).toEqual(goodPassageSet());
    expect(plan.summary).toMatchObject({
      rows: 2,
      files: 1,
      passageSets: 1,
      questions: 2,
    });
  });

  it("puts the files in the folder it is told to", () => {
    const plan = planImport(csv([choiceRow()]), [], "bank");
    expect(plan.ok && plan.files[0].path).toBe("bank/QA-9001.json");
  });

  it("fills in language, source and status, and leaves the review empty", () => {
    const row = choiceRow({ language: "", source_kind: "", status: "" });
    expect(recordsOf(csv([row]))[0]).toMatchObject({
      language: "en",
      source: { kind: "original" },
      status: "draft",
      reviewer: null,
      reviewed_on: null,
    });
  });

  it("accepts spreadsheet-style names and values", () => {
    const header = IMPORT_COLUMNS.map((name) =>
      name.replace(/_/g, " ").replace(/^./, (letter) => letter.toUpperCase()),
    );
    const row = choiceRow({
      section: "Quantitative",
      status: "Blind solved",
      source_kind: "Past paper",
      source_note: "Licensed practice book",
      answer: "b",
    });
    const text = formatCsv([
      header,
      IMPORT_COLUMNS.map((column) => row[column] ?? ""),
    ]);
    expect(recordsOf(text)[0]).toMatchObject({
      section: "quantitative",
      status: "blind_solved",
      source: { kind: "past-paper", note: "Licensed practice book" },
      answer: "B",
    });
  });

  it("reads a multi-line method cell as steps and drops empty lines", () => {
    const row = choiceRow({ method: "Step one.\n\n  Step two.  \r\n" });
    expect(recordsOf(csv([row]))[0].explanation.method).toEqual([
      "Step one.",
      "Step two.",
    ]);
  });

  it("skips empty rows but counts them in the row numbers", () => {
    const text = csv([choiceRow(), {}, choiceRow({ difficulty: "hard" })]);
    expect(problemsOf(text)).toEqual([
      {
        row: 4,
        column: "difficulty",
        message: "write a whole number (for example 3)",
      },
    ]);
  });
});

describe("a bad file", () => {
  it("names an unknown, a missing and a repeated column", () => {
    const text = formatCsv([
      ["id", "dificulty", "stem", "stem"],
      ["QA-9001", "2", "x", "y"],
    ]);
    const problems = problemsOf(text);
    expect(problems).toContainEqual({
      row: 1,
      column: "dificulty",
      message: expect.stringContaining("unknown column"),
    });
    expect(problems).toContainEqual({
      row: 1,
      column: "stem",
      message: expect.stringContaining("twice"),
    });
    expect(problems).toContainEqual({
      row: 1,
      column: "answer_line",
      message: expect.stringContaining("is missing"),
    });
  });

  it("asks for the columns a kind of row needs", () => {
    const header = IMPORT_COLUMNS.filter(
      (name) => name !== "option_c" && name !== "tolerance",
    );
    const rows = [choiceRow(), numericRow({ id: "QA-9002" })];
    const text = formatCsv([
      [...header],
      ...rows.map((row) => header.map((column) => row[column] ?? "")),
    ]);
    const problems = problemsOf(text);
    expect(problems.map((problem) => problem.column).sort()).toEqual([
      "option_c",
      "tolerance",
    ]);
    expect(problems.every((problem) => problem.row === 1)).toBe(true);
  });

  it("tells the author when the file is not comma separated", () => {
    expect(problemsOf("id;section;stem\nQA-1;verbal;x\n")).toEqual([
      { row: 1, column: null, message: expect.stringContaining("comma") },
    ]);
  });

  it("asks for UTF-8 when the text is damaged", () => {
    const text = csv([choiceRow({ stem: "Capital of Nepal is �athmandu?" })]);
    expect(problemsOf(text)).toEqual([
      { row: null, column: null, message: expect.stringContaining("UTF-8") },
    ]);
  });

  it("says when a quote is never closed, when the file is empty and when no rows follow", () => {
    expect(problemsOf('id,stem\nQA-1,"open')[0]).toMatchObject({ row: 2 });
    expect(problemsOf("")[0].message).toMatch(/empty/);
    expect(problemsOf(csv([]))[0].message).toMatch(/no question rows/);
  });

  it("flags a row with text in a column that has no name", () => {
    const text = `${csv([choiceRow()]).trimEnd()},extra cell\n`;
    expect(problemsOf(text)).toEqual([
      {
        row: 2,
        column: null,
        message: expect.stringContaining("without a name"),
      },
    ]);
  });

  it("names the row and column of a problem in a cell", () => {
    expect(problemsOf(csv([choiceRow({ why_not_a: "" })]))).toEqual([
      { row: 2, column: "why_not_a", message: "explain why option A is wrong" },
    ]);
  });

  it.each([
    ["an answer that is not an option", { answer: "E" }, "answer"],
    ["a difficulty out of range", { difficulty: "7" }, "difficulty"],
    ["a time that is too short", { target_time_sec: "5" }, "target_time_sec"],
    ["a section that does not exist", { section: "maths" }, "section"],
    ["a why_not on the right answer", { why_not_b: "No." }, "why_not_b"],
    ["an empty stem", { stem: "" }, "stem"],
    [
      "a date that is not a date",
      {
        status: "expert_reviewed",
        reviewer: "A. Person",
        reviewed_on: "15/12/2026",
      },
      "reviewed_on",
    ],
    ["a status that needs a reviewer", { status: "published" }, "reviewer"],
    [
      "a source kind that needs a note",
      { source_kind: "adapted" },
      "source_note",
    ],
  ] as [string, Row, string][])("reports %s", (_name, change, column) => {
    const problems = problemsOf(csv([choiceRow(change)]));
    expect(problems.every((problem) => problem.row === 2)).toBe(true);
    expect(problems.map((problem) => problem.column)).toContain(column);
  });

  it("gives one clear message for a number that is not a number", () => {
    expect(
      problemsOf(csv([numericRow({ answer: "12 km", tolerance: "" })])),
    ).toEqual([
      {
        row: 2,
        column: "answer",
        message: expect.stringContaining("write a number"),
      },
      {
        row: 2,
        column: "tolerance",
        message: expect.stringContaining("write a number"),
      },
    ]);
  });

  it("asks general awareness rows for valid_until and source_url", () => {
    const problems = problemsOf(
      csv([choiceRow({ section: "General Awareness" })]),
    );
    expect(problems.map((problem) => problem.column)).toEqual(
      expect.arrayContaining(["valid_until", "source_url"]),
    );
  });

  it("reports placeholder text on the row", () => {
    const [problem, ...others] = problemsOf(
      csv([choiceRow({ stem: "TODO write this question" })]),
    );
    expect(others).toEqual([]);
    expect(problem).toMatchObject({ row: 2, column: null });
    expect(problem.message).toMatch(/placeholder/);
  });

  it("keeps the method to five steps", () => {
    expect(
      problemsOf(csv([choiceRow({ method: "1\n2\n3\n4\n5\n6" })])),
    ).toEqual([
      { row: 2, column: "method", message: expect.stringContaining("5 steps") },
    ]);
  });

  it("reports options with the same text on the row", () => {
    expect(problemsOf(csv([choiceRow({ option_a: "25%" })]))).toEqual([
      { row: 2, column: null, message: "two options have the same text" },
    ]);
  });

  it("does not drop cells a row cannot use", () => {
    const numeric = problemsOf(
      csv([numericRow({ option_a: "10", why_not_a: "x" })]),
    );
    expect(numeric.map((problem) => problem.column).sort()).toEqual([
      "option_a",
      "why_not_a",
    ]);
    const choice = problemsOf(
      csv([choiceRow({ tolerance: "1", unit: "cm", passage: "A text." })]),
    );
    expect(choice.map((problem) => problem.column).sort()).toEqual([
      "passage",
      "tolerance",
      "unit",
    ]);
  });

  it("checks the type column against set_id", () => {
    expect(
      problemsOf(csv([choiceRow({ set_id: "QS-9001", type: "numeric" })])),
    ).toContainEqual({
      row: 2,
      column: "type",
      message: expect.stringContaining("set_id"),
    });
    expect(
      problemsOf(csv([choiceRow({ type: "passage_set" })])),
    ).toContainEqual({
      row: 2,
      column: "type",
      message: expect.stringContaining("set_id"),
    });
    expect(problemsOf(csv([choiceRow({ type: "essay" })]))).toContainEqual({
      row: 2,
      column: "type",
      message: expect.stringContaining("single_choice"),
    });
  });
});

describe("passage sets", () => {
  it("takes the shared fields from the first row that has them", () => {
    const rows = setRows();
    rows[1].section = "verbal";
    expect(filesOf(csv(rows)).files).toHaveLength(1);
    rows[1].section = "quantitative";
    expect(problemsOf(csv(rows))).toContainEqual({
      row: 3,
      column: "section",
      message: expect.stringContaining("row 2"),
    });
  });

  it("puts a problem inside a question on that question's row", () => {
    const rows = setRows();
    rows[1].answer = "E";
    const problems = problemsOf(csv(rows));
    expect(problems.every((problem) => problem.row === 3)).toBe(true);
    expect(problems.map((problem) => problem.column)).toContain("answer");
  });

  it("puts a problem in the set itself on the first row", () => {
    const rows = setRows();
    rows[0].passage = "";
    expect(problemsOf(csv(rows))).toContainEqual({
      row: 2,
      column: "passage",
      message: "must not be empty",
    });
  });

  it("needs at least two questions in a set", () => {
    expect(problemsOf(csv([setRows()[0]]))).toContainEqual({
      row: 2,
      column: "set_id",
      message: expect.stringContaining("at least 2"),
    });
  });
});

describe("checking against the rest of the bank", () => {
  it("reports an id used twice in the same file on the later row", () => {
    const text = csv([choiceRow(), numericRow({ id: "QA-9001" })]);
    expect(problemsOf(text)).toEqual([
      {
        row: 3,
        column: "id",
        message: "id QA-9001 is already used in drafts/QA-9001.json",
      },
    ]);
  });

  it("reports an id and a question that already exist in content", () => {
    const existing = [
      { path: "samples/QA-9001.json", text: JSON.stringify(goodChoice()) },
    ];
    expect(problemsOf(csv([choiceRow()]), existing)).toEqual([
      {
        row: 2,
        column: "id",
        message: "id QA-9001 is already used in samples/QA-9001.json",
      },
      {
        row: 2,
        column: null,
        message: "this question repeats one in samples/QA-9001.json",
      },
    ]);
  });

  it("writes nothing when any row has a problem", () => {
    const plan = planImport(
      csv([choiceRow(), numericRow({ difficulty: "x" })]),
      [],
    );
    expect(plan.ok).toBe(false);
    expect(plan).not.toHaveProperty("files");
  });
});

describe("the template", () => {
  const committed = fileURLToPath(
    new URL("../../../content/templates/import-template.csv", import.meta.url),
  );
  const rowsOf = (text: string) => {
    const result = parseCsv(text);
    if (!result.ok) throw new Error(result.message);
    return result.rows;
  };

  it("is the file content/templates/import-template.csv", () => {
    const onDisk = readFileSync(committed, "utf8").replace(/\r\n/g, "\n");
    expect(onDisk).toBe(importTemplateCsv());
  });

  it("holds examples that import once they get real ids", () => {
    const [header, ...rows] = rowsOf(importTemplateCsv());
    const idColumn = header.indexOf("id");
    const setColumn = header.indexOf("set_id");
    const withIds = rows.map((row, index) =>
      row.map((value, column) => {
        if (column === idColumn) return `QA-${9001 + index}`;
        return column === setColumn && value !== "" ? "QS-9001" : value;
      }),
    );
    expect(filesOf(formatCsv([header, ...withIds])).summary).toEqual({
      rows: 4,
      files: 3,
      singleChoice: 1,
      numeric: 1,
      passageSets: 1,
      questions: 4,
    });
  });

  it("is refused as it stands: its ids are placeholders", () => {
    const problems = problemsOf(importTemplateCsv());
    expect(problems.length).toBeGreaterThan(0);
    expect(
      problems.every(
        (problem) => problem.column === "id" || problem.column === "set_id",
      ),
    ).toBe(true);
  });
});

describe("formatImportProblem", () => {
  it("reads like a place in the sheet", () => {
    expect(
      formatImportProblem({
        row: 4,
        column: "why_not_b",
        message: "explain why option B is wrong",
      }),
    ).toBe("row 4, column why_not_b: explain why option B is wrong");
    expect(formatImportProblem({ row: 7, column: null, message: "x" })).toBe(
      "row 7: x",
    );
    expect(
      formatImportProblem({
        row: null,
        column: null,
        message: "the file is empty",
      }),
    ).toBe("the file is empty");
  });
});
