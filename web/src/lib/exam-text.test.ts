// T-036: exam numbers and marking sentences come from exam settings. This test
// reads the source and fails when one is typed by hand (D-003). Comments and
// tests are ignored; exam-settings.ts is where the text is built.
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { mockFormat, totalQuestions } from "./exam-settings";

const ROOT = join(__dirname, "..");
const HOME = "lib/exam-settings.ts";

const perSection = mockFormat.sections.map((section) => section.questions);
const counts = [...new Set([totalQuestions(mockFormat), ...perSection])];
const typed = new RegExp(
  [
    `\\b(${counts.join("|")})[- ](questions?|marks)\\b`,
    `\\b${mockFormat.durationMinutes}[- ]?min(ute)?s?\\b`,
    "negative marking",
  ].join("|"),
  "i",
);

/** Drops block comments and whole-line comments, keeping the line numbers. */
function code(source: string): string[] {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, (comment) => comment.replace(/[^\n]/g, ""))
    .split("\n")
    .map((line) => (line.trim().startsWith("//") ? "" : line));
}

function sources(folder: string): string[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const full = join(folder, entry.name);
    if (entry.isDirectory()) return sources(full);
    const isSource = /\.tsx?$/.test(entry.name);
    return isSource && !/\.test\.tsx?$/.test(entry.name) ? [full] : [];
  });
}

describe("exam text", () => {
  it("the pattern catches text typed by hand", () => {
    for (const line of [
      `<p>${totalQuestions(mockFormat)} questions</p>`,
      `"a ${mockFormat.durationMinutes}-minute paper"`,
      "There is no negative marking.",
    ]) {
      expect(typed.test(line)).toBe(true);
    }
  });

  it("no page types an exam number by hand", () => {
    const found = sources(ROOT).flatMap((path) => {
      const name = relative(ROOT, path).split("\\").join("/");
      if (name === HOME) return [];
      return code(readFileSync(path, "utf8")).flatMap((line, index) =>
        typed.test(line) ? [`${name}:${index + 1}: ${line.trim()}`] : [],
      );
    });
    expect(found).toEqual([]);
  });
});
