import { checkContentFiles, type ContentFile } from "./content-check";
import { formatCsv, parseCsv } from "./csv";
import {
  checkQuestionRecord,
  OPTION_KEYS,
  QUESTION_LANGUAGES,
  QUESTION_SECTIONS,
  QUESTION_STATUSES,
  SOURCE_KINDS,
} from "./question-schema";

/**
 * Spreadsheet import (T-032, file side). A CSV with one row per question
 * becomes question records. Every record goes through the shared schema, then
 * through the cross-file checks against what is already in content/ (ids and
 * repeated questions). Any problem means no files at all, and every problem
 * names its spreadsheet row and column. The column list is in content/README.md.
 * This file does no input or output: the script reads and writes the files.
 */

/** Every column the importer knows, in the order the template uses. */
export const IMPORT_COLUMNS = [
  "id",
  "set_id",
  "type",
  "section",
  "topic",
  "subtopic",
  "difficulty",
  "target_time_sec",
  "stem",
  "option_a",
  "option_b",
  "option_c",
  "option_d",
  "answer",
  "tolerance",
  "unit",
  "answer_line",
  "method",
  "why_not_a",
  "why_not_b",
  "why_not_c",
  "why_not_d",
  "shortcut",
  "trap",
  "concept_link",
  "passage",
  "language",
  "source_kind",
  "source_note",
  "status",
  "author",
  "reviewer",
  "reviewed_on",
  "valid_until",
  "source_url",
] as const;

const LETTERS = ["a", "b", "c", "d"] as const;

/** The first row must have these columns, whatever the rows are. */
const REQUIRED_COLUMNS: string[] = [
  "id",
  "section",
  "topic",
  "author",
  "difficulty",
  "target_time_sec",
  "stem",
  "answer",
  "answer_line",
  "method",
];

/** Only multiple choice rows use these. */
const CHOICE_COLUMNS: string[] = [
  "option_a",
  "option_b",
  "option_c",
  "option_d",
  "why_not_a",
  "why_not_b",
  "why_not_c",
  "why_not_d",
];

/** One value for a whole record or passage set: the first row that has one. */
const RECORD_COLUMNS: string[] = [
  "section",
  "topic",
  "subtopic",
  "language",
  "source_kind",
  "source_note",
  "status",
  "author",
  "reviewer",
  "reviewed_on",
  "valid_until",
  "source_url",
  "passage",
];

export type ImportProblem = {
  row: number | null;
  column: string | null;
  message: string;
};

export type ImportSummary = {
  rows: number;
  files: number;
  singleChoice: number;
  numeric: number;
  passageSets: number;
  questions: number;
};

export type ImportPlan =
  | { ok: true; files: ContentFile[]; summary: ImportSummary }
  | { ok: false; problems: ImportProblem[] };

/** "row 4, column why_not_b: explain why option B is wrong" */
export function formatImportProblem(problem: ImportProblem): string {
  if (problem.row === null) return problem.message;
  const column = problem.column === null ? "" : `, column ${problem.column}`;
  return `row ${problem.row}${column}: ${problem.message}`;
}

type SheetRow = { row: number; cells: Record<string, string> };
type Kind = "single_choice" | "numeric" | "passage_set";
/** A single question, or all the rows of one passage set. */
type Item = { kind: Kind; sheets: SheetRow[] };

const cell = (sheet: SheetRow, column: string) => sheet.cells[column] ?? "";

const squash = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, "");

/** "Past paper" and "past-paper" mean the same. Anything else is left for the schema to reject. */
function matchChoice(value: string, allowed: readonly string[]): string {
  return allowed.find((item) => squash(item) === squash(value)) ?? value;
}

function collector() {
  const list: ImportProblem[] = [];
  const reported = new Set<string>();
  return {
    list,
    add(row: number | null, column: string | null, message: string) {
      list.push({ row, column, message });
      if (row !== null && column !== null) reported.add(`${row}:${column}`);
    },
    /** For problems the schema found: skipped when a clearer one is already there. */
    addFromSchema(row: number, column: string | null, message: string) {
      if (column !== null && reported.has(`${row}:${column}`)) return;
      list.push({ row, column, message });
    },
  };
}
type Problems = ReturnType<typeof collector>;

function readHeader(raw: string[], problems: Problems): string[] | null {
  if (raw.length === 1 && /[;\t]/.test(raw[0])) {
    problems.add(
      1,
      null,
      'the first row is not comma separated: save the sheet as "CSV UTF-8 (comma delimited)"',
    );
    return null;
  }
  const header = raw.map((name) =>
    name
      .trim()
      .toLowerCase()
      .replace(/[\s-]+/g, "_"),
  );
  const known = new Set<string>(IMPORT_COLUMNS);
  const seen = new Set<string>();
  for (const name of header) {
    if (name === "") continue;
    if (!known.has(name)) {
      problems.add(
        1,
        name,
        "unknown column: the names are in content/README.md",
      );
    } else if (seen.has(name)) {
      problems.add(1, name, "appears twice in the first row");
    }
    seen.add(name);
  }
  for (const name of REQUIRED_COLUMNS) {
    if (!seen.has(name)) {
      problems.add(1, name, "is missing: add this column to the first row");
    }
  }
  return problems.list.length > 0 ? null : header;
}

function readRows(
  grid: string[][],
  header: string[],
  problems: Problems,
): SheetRow[] {
  const rows: SheetRow[] = [];
  grid.slice(1).forEach((values, index) => {
    const row = index + 2;
    if (values.every((value) => value.trim() === "")) return;
    const stray = values.some(
      (value, i) =>
        value.trim() !== "" && (i >= header.length || header[i] === ""),
    );
    if (stray) {
      problems.add(
        row,
        null,
        "has text in a column without a name in the first row (a comma inside a cell needs the cell in quotes)",
      );
      return;
    }
    const cells: Record<string, string> = {};
    header.forEach((name, i) => {
      if (name !== "") cells[name] = (values[i] ?? "").trim();
    });
    rows.push({ row, cells });
  });
  return rows;
}

function kindOf(sheet: SheetRow, problems: Problems): Kind | null {
  const setId = cell(sheet, "set_id");
  const type = matchChoice(cell(sheet, "type"), [
    "single_choice",
    "numeric",
    "passage_set",
  ]);
  if (setId !== "") {
    if (type !== "" && type !== "passage_set") {
      problems.add(
        sheet.row,
        "type",
        "a row with a set_id belongs to a passage set: leave type empty or write passage_set",
      );
      return null;
    }
    return "passage_set";
  }
  if (type === "" || type === "single_choice") return "single_choice";
  if (type === "numeric") return "numeric";
  problems.add(
    sheet.row,
    "type",
    type === "passage_set"
      ? "a passage set row needs a set_id (for example QS-0001)"
      : "must be single_choice or numeric (rows with a set_id are passage sets)",
  );
  return null;
}

/** Rows with the same set_id become one item, in the order the set first appears. */
function groupRows(sheets: SheetRow[], problems: Problems): Item[] {
  const items: Item[] = [];
  const sets = new Map<string, Item>();
  for (const sheet of sheets) {
    const kind = kindOf(sheet, problems);
    if (kind === null) continue;
    if (kind !== "passage_set") {
      items.push({ kind, sheets: [sheet] });
      continue;
    }
    const setId = cell(sheet, "set_id");
    const set = sets.get(setId);
    if (set) {
      set.sheets.push(sheet);
    } else {
      const created: Item = { kind, sheets: [sheet] };
      sets.set(setId, created);
      items.push(created);
    }
  }
  return items;
}

function checkKindColumns(header: string[], items: Item[], problems: Problems) {
  const present = new Set(header);
  const kinds = new Set(items.map((item) => item.kind));
  const need = (columns: string[], reason: string) => {
    for (const column of columns) {
      if (!present.has(column)) {
        problems.add(1, column, `is missing: ${reason}`);
      }
    }
  };
  if (kinds.has("single_choice") || kinds.has("passage_set")) {
    need(CHOICE_COLUMNS, "multiple choice rows need it");
  }
  if (kinds.has("numeric")) need(["tolerance"], "numeric rows need it");
  if (kinds.has("passage_set")) need(["passage"], "passage set rows need it");
}

/** A cell the record would not use is a mistake, not something to drop quietly. */
function checkStrayCells(item: Item, problems: Problems) {
  for (const sheet of item.sheets) {
    const flag = (columns: string[], reason: string) => {
      for (const column of columns) {
        if (cell(sheet, column) !== "") problems.add(sheet.row, column, reason);
      }
    };
    if (item.kind === "numeric") {
      flag(
        CHOICE_COLUMNS,
        "only multiple choice rows use this column: clear it, or make the row single_choice",
      );
    } else {
      flag(
        ["tolerance", "unit"],
        "only numeric rows use this column: clear it, or make the row numeric",
      );
    }
    if (item.kind !== "passage_set") {
      flag(
        ["passage"],
        "only passage set rows use this column: give the rows a set_id",
      );
    }
  }
}

/** "2-Jan" or "Jan-25": what Excel shows after it reads "1/2" as a date. */
const EXCEL_DATE =
  /^(\d{1,2}-(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)|(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)-\d{2})$/i;

/** What a spreadsheet does to a sheet without saying so. */
function checkSpreadsheetDamage(sheets: SheetRow[], problems: Problems) {
  for (const sheet of sheets) {
    for (const [column, value] of Object.entries(sheet.cells)) {
      // A file saved in an old encoding holds "?" for each letter it lost.
      if (value.includes("???")) {
        problems.add(
          sheet.row,
          column,
          'has "???": letters were lost, so save the sheet as "CSV UTF-8 (comma delimited)"',
        );
      } else if (
        (column.startsWith("option_") || column === "answer") &&
        EXCEL_DATE.test(value)
      ) {
        problems.add(
          sheet.row,
          column,
          `"${value}" looks like a fraction or ratio that Excel turned into a date: format the cell as Text and type it again (write a real date in words)`,
        );
      }
    }
  }
}

/** Columns with a fixed list of values: "Verbal" and "verbal" are the same there. */
const LIST_COLUMNS = ["section", "language", "source_kind", "status"];
const comparable = (column: string, value: string) =>
  LIST_COLUMNS.includes(column) ? squash(value) : value;

function mergeRecordColumns(
  sheets: SheetRow[],
  problems: Problems,
): Record<string, string> {
  const merged: Record<string, string> = {};
  const firstRow: Record<string, number> = {};
  for (const sheet of sheets) {
    for (const column of RECORD_COLUMNS) {
      const value = cell(sheet, column);
      if (value === "") continue;
      if (!(column in merged)) {
        merged[column] = value;
        firstRow[column] = sheet.row;
      } else if (
        comparable(column, merged[column]) !== comparable(column, value)
      ) {
        problems.add(
          sheet.row,
          column,
          `differs from row ${firstRow[column]}: a passage set has one ${column}, so leave it empty in the later rows`,
        );
      }
    }
  }
  return merged;
}

function wholeNumber(
  sheet: SheetRow,
  column: string,
  problems: Problems,
): number | string {
  const value = cell(sheet, column);
  if (/^\d+$/.test(value)) return Number(value);
  problems.add(sheet.row, column, "write a whole number (for example 3)");
  return value;
}

function plainNumber(
  sheet: SheetRow,
  column: string,
  problems: Problems,
): number | string {
  const value = cell(sheet, column);
  if (/^-?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(value)) return Number(value);
  problems.add(
    sheet.row,
    column,
    'write a number such as 12.5 (no commas, units or "%")',
  );
  return value;
}

function explanationOf(
  sheet: SheetRow,
  choice: boolean,
): Record<string, unknown> {
  const explanation: Record<string, unknown> = {
    answer_line: cell(sheet, "answer_line"),
    method: cell(sheet, "method")
      .split(/\r\n?|\n/)
      .map((step) => step.trim())
      .filter((step) => step !== ""),
  };
  if (choice) {
    const whyNot: Record<string, string> = {};
    for (const letter of LETTERS) {
      const text = cell(sheet, `why_not_${letter}`);
      if (text !== "") whyNot[letter.toUpperCase()] = text;
    }
    explanation.why_not = whyNot;
  }
  for (const column of ["shortcut", "trap", "concept_link"]) {
    const text = cell(sheet, column);
    if (text !== "") explanation[column] = text;
  }
  return explanation;
}

function choiceQuestion(sheet: SheetRow, problems: Problems) {
  return {
    id: cell(sheet, "id"),
    difficulty: wholeNumber(sheet, "difficulty", problems),
    target_time_sec: wholeNumber(sheet, "target_time_sec", problems),
    stem: cell(sheet, "stem"),
    options: OPTION_KEYS.map((key, index) => ({
      key,
      text: cell(sheet, `option_${LETTERS[index]}`),
    })),
    answer: cell(sheet, "answer").toUpperCase(),
    explanation: explanationOf(sheet, true),
  };
}

function recordFields(merged: Record<string, string>) {
  const value = (column: string) => merged[column] ?? "";
  return {
    section: matchChoice(value("section"), QUESTION_SECTIONS),
    topic: value("topic"),
    ...(value("subtopic") !== "" ? { subtopic: value("subtopic") } : {}),
    language: matchChoice(value("language") || "en", QUESTION_LANGUAGES),
    source: {
      kind: matchChoice(value("source_kind") || "original", SOURCE_KINDS),
      ...(value("source_note") !== "" ? { note: value("source_note") } : {}),
    },
    status: matchChoice(value("status") || "draft", QUESTION_STATUSES),
    author: value("author"),
    reviewer: value("reviewer") || null,
    reviewed_on: value("reviewed_on") || null,
    ...(value("valid_until") !== ""
      ? { valid_until: value("valid_until") }
      : {}),
    ...(value("source_url") !== "" ? { source_url: value("source_url") } : {}),
  };
}

/** The record as it will be written; the key order follows content/samples. */
function recordOf(item: Item, problems: Problems): Record<string, unknown> {
  const merged = mergeRecordColumns(item.sheets, problems);
  const fields = recordFields(merged);
  const first = item.sheets[0];

  if (item.kind === "passage_set") {
    return {
      id: cell(first, "set_id"),
      type: "passage_set",
      ...fields,
      passage: merged.passage ?? "",
      questions: item.sheets.map((sheet) => choiceQuestion(sheet, problems)),
    };
  }
  if (item.kind === "numeric") {
    const unit = cell(first, "unit");
    return {
      id: cell(first, "id"),
      type: "numeric",
      ...fields,
      difficulty: wholeNumber(first, "difficulty", problems),
      target_time_sec: wholeNumber(first, "target_time_sec", problems),
      stem: cell(first, "stem"),
      answer: plainNumber(first, "answer", problems),
      tolerance: plainNumber(first, "tolerance", problems),
      ...(unit !== "" ? { unit } : {}),
      explanation: explanationOf(first, false),
    };
  }
  const { id, ...question } = choiceQuestion(first, problems);
  return { id, type: "single_choice", ...fields, ...question };
}

/** The schema reports "explanation.why_not.B: ..."; split that into a path and a message. */
function splitProblem(text: string): { path: string[]; message: string } {
  const at = text.indexOf(": ");
  const head = at === -1 ? "" : text.slice(0, at);
  const message = at === -1 ? text : text.slice(at + 2);
  const path = head === "" || head === "(record)" ? [] : head.split(".");
  return { path, message };
}

function columnFor(path: string[]): string | null {
  const [head, second, third] = path;
  if (head === undefined) return null;
  if (head === "source")
    return second === "note" ? "source_note" : "source_kind";
  if (head === "options") {
    const index = Number(second);
    return second !== undefined && index >= 0 && index < LETTERS.length
      ? `option_${LETTERS[index]}`
      : null;
  }
  if (head === "explanation") {
    if (second === "why_not")
      return third ? `why_not_${third.toLowerCase()}` : null;
    return second ?? null;
  }
  return head;
}

function placeOf(
  item: Item,
  path: string[],
): { sheet: SheetRow; column: string | null } {
  if (item.kind !== "passage_set") {
    return { sheet: item.sheets[0], column: columnFor(path) };
  }
  if (path[0] === "questions" && /^\d+$/.test(path[1] ?? "")) {
    return {
      sheet: item.sheets[Number(path[1])] ?? item.sheets[0],
      column: columnFor(path.slice(2)),
    };
  }
  let column: string | null = columnFor(path);
  if (path[0] === "id" || path[0] === "questions") column = "set_id";
  return { sheet: item.sheets[0], column };
}

/**
 * Turns the CSV text into files to write under content/<folder>/, or into the
 * list of problems. `existing` holds every file already under content/, so ids
 * and repeated questions are caught across the whole bank.
 */
export function planImport(
  csvText: string,
  existing: ContentFile[],
  folder = "drafts",
): ImportPlan {
  const problems = collector();
  const failed = (): ImportPlan => ({
    ok: false,
    problems: [...problems.list].sort((a, b) => (a.row ?? 0) - (b.row ?? 0)),
  });

  if (csvText.includes("�")) {
    problems.add(
      null,
      null,
      'the file is not UTF-8 text (some characters are damaged): save it as "CSV UTF-8 (comma delimited)"',
    );
    return failed();
  }
  const grid = parseCsv(csvText);
  if (!grid.ok) {
    problems.add(grid.row, null, grid.message);
    return failed();
  }
  if (grid.rows.length === 0) {
    problems.add(
      null,
      null,
      "the file is empty: the first row holds the column names",
    );
    return failed();
  }
  const header = readHeader(grid.rows[0], problems);
  if (header === null) return failed();

  const sheets = readRows(grid.rows, header, problems);
  const items = groupRows(sheets, problems);
  checkSpreadsheetDamage(sheets, problems);
  if (sheets.length === 0 && problems.list.length === 0) {
    problems.add(null, null, "there are no question rows below the first row");
  }
  checkKindColumns(header, items, problems);
  if (problems.list.some((problem) => problem.row === 1)) return failed();

  const files: ContentFile[] = [];
  const owners = new Map<string, Item>();
  const count = { singleChoice: 0, numeric: 0, passageSets: 0, questions: 0 };
  for (const item of items) {
    checkStrayCells(item, problems);
    const raw = recordOf(item, problems);
    const result = checkQuestionRecord(raw);
    if (!result.ok) {
      for (const text of result.problems) {
        const { path, message } = splitProblem(text);
        const place = placeOf(item, path);
        problems.addFromSchema(place.sheet.row, place.column, message);
      }
      continue;
    }
    const path = `${folder}/${String(raw.id)}.json`;
    files.push({ path, text: `${JSON.stringify(raw, null, 2)}\n` });
    owners.set(path, item);
    if (item.kind === "single_choice") count.singleChoice += 1;
    if (item.kind === "numeric") count.numeric += 1;
    if (item.kind === "passage_set") count.passageSets += 1;
    count.questions += item.kind === "passage_set" ? item.sheets.length : 1;
  }

  for (const problem of checkContentFiles([...existing, ...files]).problems) {
    const item = owners.get(problem.path);
    if (item === undefined) continue;
    const used = /^id (\S+) is already used in /.exec(problem.message);
    const sheet =
      (used && item.sheets.findLast((s) => cell(s, "id") === used[1])) ||
      item.sheets[0];
    const column =
      used === null ? null : used[1].startsWith("QS-") ? "set_id" : "id";
    problems.add(sheet.row, column, problem.message);
  }

  if (problems.list.length > 0) return failed();
  return {
    ok: true,
    files,
    summary: { rows: sheets.length, files: files.length, ...count },
  };
}

const TEMPLATE_ROWS: Record<string, string>[] = [
  {
    id: "QA-XXXX",
    section: "quantitative",
    topic: "percentages-profit-loss",
    subtopic: "profit-percentage",
    difficulty: "2",
    target_time_sec: "60",
    stem: "A shop buys a pen for 40 and sells it for 50. What is the profit percentage?",
    option_a: "10%",
    option_b: "20%",
    option_c: "25%",
    option_d: "80%",
    answer: "C",
    answer_line: "The profit is 25%.",
    method: "Profit = 50 - 40 = 10.\nProfit percentage = 10 / 40 x 100 = 25%.",
    why_not_a: "10 is the profit amount, not the percentage.",
    why_not_b:
      "Divides the profit by the selling price (10 / 50) instead of the cost price.",
    why_not_d: "80% is the cost as a share of the selling price (40 / 50).",
    shortcut:
      "Profit percentage is taken on the cost price unless the question says otherwise.",
    trap: "Dividing by the selling price.",
    language: "en",
    source_kind: "original",
    status: "draft",
    author: "Your name",
  },
  {
    id: "QA-XXXX",
    type: "numeric",
    section: "quantitative",
    topic: "time-and-work",
    difficulty: "2",
    target_time_sec: "75",
    stem: "One pipe fills a tank in 6 hours and another in 3 hours. How many hours do both take together?",
    answer: "2",
    tolerance: "0.01",
    unit: "hours",
    answer_line: "Both pipes take 2 hours together.",
    method: "1/6 + 1/3 = 1/2 of the tank per hour.\n1 / (1/2) = 2 hours.",
    language: "en",
    source_kind: "original",
    status: "draft",
    author: "Your name",
  },
  {
    set_id: "QS-XXXX",
    id: "QA-XXXX",
    section: "verbal",
    topic: "reading-comprehension",
    difficulty: "1",
    target_time_sec: "45",
    stem: "What happens to prices when a landslide blocks the road?",
    option_a: "They rise within days.",
    option_b: "They fall.",
    option_c: "They stay the same.",
    option_d: "They are set by law.",
    answer: "A",
    answer_line: "Prices rise within a few days.",
    method:
      "Find the sentence about the landslide.\nIt says prices rise within a few days.",
    why_not_b: "The passage says prices rise, not fall.",
    why_not_c: "The passage says prices change.",
    why_not_d: "Laws are not mentioned.",
    passage:
      "Many hill towns depend on a single road for their supplies. When a landslide blocks the road, prices rise within a few days.",
    language: "en",
    source_kind: "original",
    status: "draft",
    author: "Your name",
  },
  {
    set_id: "QS-XXXX",
    id: "QA-XXXX",
    difficulty: "2",
    target_time_sec: "45",
    stem: "What do the hill towns need the road for?",
    option_a: "To attract tourists.",
    option_b: "To bring in supplies.",
    option_c: "To send children to school.",
    option_d: "To carry out the harvest.",
    answer: "B",
    answer_line: "They need the road for their supplies.",
    method:
      "Read the first sentence.\nIt says the towns depend on the road for supplies.",
    why_not_a: "Tourists are not mentioned.",
    why_not_c: "Schools are not mentioned.",
    why_not_d: "The harvest is not mentioned.",
  },
];

/** The CSV an author starts from: the column names and four example rows (ids are placeholders). */
export function importTemplateCsv(): string {
  return formatCsv([
    [...IMPORT_COLUMNS],
    ...TEMPLATE_ROWS.map((row) =>
      IMPORT_COLUMNS.map((column) => row[column] ?? ""),
    ),
  ]);
}
