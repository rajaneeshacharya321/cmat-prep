import { describe, expect, it } from "vitest";
import { parseSheets } from "./desk";

const good = { at: 1797000000000, score: 6, total: 8, weakest: null };

// Raw text, because JSON.stringify turns Infinity into null.
const stored = (at: string, score: string, total: string) =>
  `[{"at":${at},"score":${score},"total":${total},"weakest":null}]`;

describe("saved sheets with impossible numbers", () => {
  it.each([
    ["an endless time", stored("1e999", "6", "8")],
    ["a time no Date can hold", stored("9e15", "6", "8")],
    ["an endless score", stored("1797000000000", "1e999", "8")],
    ["an endless total", stored("1797000000000", "6", "-1e999")],
  ])("leaves out %s", (_, raw) => {
    expect(parseSheets(raw)).toEqual([]);
  });

  it("keeps the good sheets around a bad one", () => {
    const raw = `[${JSON.stringify(good)},{"at":1e999,"score":1,"total":1}]`;
    expect(parseSheets(raw)).toEqual([good]);
  });

  it("drops an endless answered count but keeps the sheet", () => {
    const raw = `[{"at":${good.at},"score":6,"total":8,"answered":1e999}]`;
    expect(parseSheets(raw)).toEqual([good]);
  });
});
