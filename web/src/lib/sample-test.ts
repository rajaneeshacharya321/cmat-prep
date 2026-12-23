// State helpers for the sample test screen (T-013).
import { paperId } from "./attempt";
import { demoGroups } from "./home-demo";
import type { Answered } from "./mistake-notebook";
import { moreSample } from "./sample-questions";

// The questions the sample test asks, and their fingerprint, so a saved attempt
// is only restored on the same paper (T-135).
export const samplePaper = demoGroups.flatMap((group, i) => [
  ...group,
  ...moreSample[i],
]);

// Saved answers are positions, so changed or reordered options make another
// paper too, not only changed prompts.
export function paperOf(
  items: readonly { prompt: string; options: readonly string[] }[],
): string {
  return paperId(
    items.map((item) => [item.prompt, ...item.options].join("\n")),
  );
}
export const SAMPLE_PAPER_ID = paperOf(samplePaper);

// A sample question's id in the mistake notebook (T-072). It comes from the
// wording, so a rewritten question starts afresh and reordering changes nothing.
export function questionId(prompt: string): string {
  return `sample-${paperId([prompt])}`;
}

// One submitted sheet as the notebook reads it. A blank counts as wrong.
export function sheetAnswers(
  paper: readonly { category: string; prompt: string; answer: number }[],
  marks: readonly (number | null)[],
): Answered[] {
  return paper.map((item, i) => ({
    id: questionId(item.prompt),
    category: item.category,
    correct: marks[i] === item.answer,
  }));
}

// Questions on one sheet, on the test screen and in the scan strip (T-143 P5e).
export const PER_PAGE = 10;

export type PaletteState = "new" | "open" | "done" | "marked";

export function paletteState(
  seen: boolean,
  answer: number | null,
  flagged: boolean,
): PaletteState {
  if (flagged) return "marked";
  if (answer !== null) return "done";
  return seen ? "open" : "new";
}

export function formatClock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

// The sheet section of each demo question's category (the home page's four
// topics), so a question lands in the right column of the answer sheet.
const SECTION_OF_CATEGORY = new Map([
  ["Verbal", "verbal"],
  ["Quant", "quantitative"],
  ["Logic", "logical"],
  ["General awareness", "general-awareness"],
]);

export function sectionOfCategory(category: string): string {
  const id = SECTION_OF_CATEGORY.get(category);
  if (!id) throw new Error(`The sheet has no section for ${category}`);
  return id;
}
