import { describe, expect, it } from "vitest";
import { importTemplateCsv, planImport } from "./content-import";
import { formatCsv, parseCsv } from "./csv";

/** The template with real ids; `edit` changes cells before it is read back. */
function sheet(
  edit: (set: (row: number, col: string, v: string) => void) => void,
) {
  const read = parseCsv(importTemplateCsv());
  if (!read.ok) throw new Error(read.message);
  const rows = read.rows;
  const set = (row: number, col: string, value: string) => {
    rows[row][rows[0].indexOf(col)] = value;
  };
  ["QA-9001", "QA-9002", "QA-9003", "QA-9004"].forEach((id, i) =>
    set(i + 1, "id", id),
  );
  set(3, "set_id", "QS-9001");
  set(4, "set_id", "QS-9001");
  edit(set);
  return formatCsv(rows);
}

describe("content import: spreadsheet quirks", () => {
  it("reports an unescaped quote inside a quoted cell instead of dropping it", () => {
    expect(parseCsv('a,b\n1,"say "no" twice"\n')).toMatchObject({
      ok: false,
      row: 2,
    });
    expect(parseCsv('a,b\n"x""",""\r\n"y" ,z')).toEqual({
      ok: true,
      rows: [
        ["a", "b"],
        ['x"', ""],
        ["y ", "z"],
      ],
    });
  });

  it("accepts a later passage row that differs only in capitals", () => {
    const plan = planImport(
      sheet((set) => {
        set(4, "section", "Verbal");
        set(4, "language", "EN");
        set(4, "status", "Draft");
      }),
      [],
    );
    expect(plan).toMatchObject({ ok: true });
  });

  it("still reports a passage row with a different value", () => {
    const plan = planImport(
      sheet((set) => set(4, "section", "quantitative")),
      [],
    );
    expect(plan).toMatchObject({
      ok: false,
      problems: [{ row: 5, column: "section" }],
    });
  });

  it("splits method steps at a lone carriage return", () => {
    const plan = planImport(
      sheet((set) => set(1, "method", "First step.\rSecond step.")),
      [],
    );
    if (!plan.ok) throw new Error(JSON.stringify(plan.problems));
    const file = plan.files.find((f) => f.path.endsWith("QA-9001.json"));
    expect(JSON.parse(file?.text ?? "{}").explanation.method).toEqual([
      "First step.",
      "Second step.",
    ]);
  });
});
