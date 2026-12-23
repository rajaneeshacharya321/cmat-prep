/**
 * Reads and writes CSV text (RFC 4180). A field may be quoted, and a quoted
 * field may hold commas, line breaks and doubled quotes. A leading byte order
 * mark is ignored, and CRLF, LF and CR all end a row. Cells come back exactly
 * as written: trimming is the caller's job.
 */

export type CsvRead =
  { ok: true; rows: string[][] } | { ok: false; row: number; message: string };

export function parseCsv(input: string): CsvRead {
  const text = input.replace(/^﻿/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  let quotedField = false;

  const endField = () => {
    row.push(field);
    field = "";
    quotedField = false;
  };
  const endRow = () => {
    endField();
    rows.push(row);
    row = [];
  };

  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (inQuotes) {
      if (char !== '"') {
        field += char;
      } else if (text[i + 1] === '"') {
        field += '"';
        i += 1;
      } else {
        inQuotes = false;
      }
    } else if (char === '"' && field === "" && !quotedField) {
      inQuotes = true;
      quotedField = true;
    } else if (char === ",") {
      endField();
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && text[i + 1] === "\n") i += 1;
      endRow();
    } else if (quotedField && char !== " " && char !== "\t") {
      // `"say "no" twice"` would otherwise lose a quote without a word.
      return {
        ok: false,
        row: rows.length + 1,
        message:
          "there is text after a closing quote (write a quote inside a quoted cell twice)",
      };
    } else {
      field += char;
    }
  }

  if (inQuotes) {
    return {
      ok: false,
      row: rows.length + 1,
      message: "a quote is opened but never closed",
    };
  }
  if (field !== "" || quotedField || row.length > 0) endRow();
  return { ok: true, rows };
}

function quoteField(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

/** Writes rows as CSV text: LF line ends, quotes only where a cell needs them. */
export function formatCsv(rows: string[][]): string {
  if (rows.length === 0) return "";
  return `${rows.map((row) => row.map(quoteField).join(",")).join("\n")}\n`;
}
