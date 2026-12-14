// State helpers for the sample test screen (T-013).
import { paperId } from "./attempt";
import { demoGroups } from "./home-demo";
import { moreSample } from "./sample-questions";

// The questions the sample test asks, and their fingerprint, so a saved attempt
// is only restored on the same paper (T-135).
export const samplePaper = demoGroups.flatMap((group, i) => [
  ...group,
  ...moreSample[i],
]);
export const SAMPLE_PAPER_ID = paperId(samplePaper.map((item) => item.prompt));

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
