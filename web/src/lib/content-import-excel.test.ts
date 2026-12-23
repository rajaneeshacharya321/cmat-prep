import { describe, expect, it } from "vitest";
import { importTemplateCsv, planImport } from "./content-import";
import { formatCsv, parseCsv } from "./csv";

/** The template with real ids, then one cell of the first question changed. */
function sheetWith(column: string, value: string): string {
  const read = parseCsv(importTemplateCsv());
  if (!read.ok) throw new Error(read.message);
  const [header, ...rows] = read.rows;
  const at = (name: string) => header.indexOf(name);
  rows.forEach((row, index) => {
    row[at("id")] = `QA-900${index + 1}`;
    if (row[at("set_id")]) row[at("set_id")] = "QS-9001";
  });
  rows[0][at(column)] = value;
  return formatCsv([header, ...rows]);
}

function problemsOf(csv: string) {
  const plan = planImport(csv, []);
  return plan.ok ? [] : plan.problems;
}

describe("spreadsheet damage", () => {
  it("accepts the filled template, with or without a byte order mark", () => {
    const csv = sheetWith("topic", "percentages");
    expect(problemsOf(csv)).toEqual([]);
    expect(problemsOf(`\uFEFF${csv}`)).toEqual([]);
  });

  it.each(["2-Jan", "Jan-25", "12-dec"])(
    "refuses the option %s, which Excel made from a fraction",
    (value) => {
      expect(problemsOf(sheetWith("option_a", value))).toEqual([
        {
          row: 2,
          column: "option_a",
          message: expect.stringContaining("into a date"),
        },
      ]);
    },
  );

  it.each(["1/2", "3:4", "January 2", "2 June 2015", "Mar"])(
    "keeps the option %s",
    (value) => {
      expect(problemsOf(sheetWith("option_a", value))).toEqual([]);
    },
  );

  it("refuses letters lost to an old encoding", () => {
    expect(problemsOf(sheetWith("stem", "????? ?? ????"))).toEqual([
      { row: 2, column: "stem", message: expect.stringContaining("CSV UTF-8") },
    ]);
  });

  it("keeps Nepali text and an ordinary question mark", () => {
    expect(problemsOf(sheetWith("stem", "आधा कति हो??"))).toEqual([]);
  });
});
