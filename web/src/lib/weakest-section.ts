// The section or sections to practise next after one attempt (T-070).
import type { SectionSummary } from "./review-summary";

/** All sections tied for the lowest share right. Empty when all are full. */
export function weakestSections(
  summaries: readonly SectionSummary[],
): string[] {
  const lowest = Math.min(...summaries.map((summary) => summary.share));
  if (!(lowest < 1)) return [];
  return summaries
    .filter((summary) => summary.share === lowest)
    .map((summary) => summary.section);
}
