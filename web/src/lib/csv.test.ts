import { describe, expect, it } from "vitest";
import { formatCsv, parseCsv } from "./csv";

const rowsOf = (text: string) => {
  const result = parseCsv(text);
  if (!result.ok) throw new Error(result.message);
  return result.rows;
};

describe("parseCsv", () => {
  it("reads plain rows and keeps empty cells", () => {
    expect(rowsOf("a,b,c\n1,,3\n")).toEqual([
      ["a", "b", "c"],
      ["1", "", "3"],
    ]);
  });

  it("reads quoted cells with commas, doubled quotes and line breaks", () => {
    const text =
      'id,note\nQA-1,"one, two"\nQA-2,"say ""hi"""\nQA-3,"line one\nline two"\n';
    expect(rowsOf(text)).toEqual([
      ["id", "note"],
      ["QA-1", "one, two"],
      ["QA-2", 'say "hi"'],
      ["QA-3", "line one\nline two"],
    ]);
  });

  it("ends rows at CRLF, LF or CR and needs no final line break", () => {
    expect(rowsOf("a,b\r\n1,2\r3,4")).toEqual([
      ["a", "b"],
      ["1", "2"],
      ["3", "4"],
    ]);
  });

  it("ignores a byte order mark", () => {
    expect(rowsOf("﻿id,stem\nQA-1,x")[0]).toEqual(["id", "stem"]);
  });

  it("keeps an empty line as a row with one empty cell", () => {
    expect(rowsOf("a\n\nb\n")).toEqual([["a"], [""], ["b"]]);
  });

  it("keeps a trailing empty cell, quoted or not", () => {
    expect(rowsOf("a,\n")).toEqual([["a", ""]]);
    expect(rowsOf('a,""')).toEqual([["a", ""]]);
  });

  it("keeps a quote in the middle of an unquoted cell as text", () => {
    expect(rowsOf('5" long,x')).toEqual([['5" long', "x"]]);
  });

  it("keeps Devanagari text as it is", () => {
    expect(rowsOf("प्रश्न,उत्तर\nनेपालको राजधानी?,काठमाडौं")).toEqual([
      ["प्रश्न", "उत्तर"],
      ["नेपालको राजधानी?", "काठमाडौं"],
    ]);
  });

  it("says in which row a quote was never closed", () => {
    expect(parseCsv('a,b\n1,"never closed\n')).toEqual({
      ok: false,
      row: 2,
      message: "a quote is opened but never closed",
    });
  });

  it("returns no rows for an empty file", () => {
    expect(rowsOf("")).toEqual([]);
  });
});

describe("formatCsv", () => {
  it("quotes only the cells that need it", () => {
    expect(
      formatCsv([
        ["a", "b,c"],
        ['say "hi"', "x\ny"],
      ]),
    ).toBe('a,"b,c"\n"say ""hi""","x\ny"\n');
  });

  it("writes nothing for no rows", () => {
    expect(formatCsv([])).toBe("");
  });

  it("reads back what it wrote", () => {
    const rows = [
      ["id", "method"],
      ["QA-1", "Step one.\nStep two, with a comma."],
      ["", '"quoted"'],
    ];
    expect(rowsOf(formatCsv(rows))).toEqual(rows);
  });
});
