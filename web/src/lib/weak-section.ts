// Which section to practise next (T-050): the one with the lowest share of right
// answers in finished tests, among those that have practice questions.
export type SectionScore = {
  section: string;
  total: number;
  correct: number;
  recentTotal: number;
  recentCorrect: number;
};

// Fewer answered questions than this say too little about a section.
export const ENOUGH = 5;

export function weakestSection(
  scores: SectionScore[],
  open: string[],
): { section: string; percent: number } | null {
  let weakest: { section: string; share: number } | null = null;
  for (const score of scores) {
    if (!open.includes(score.section)) continue;
    const recent = score.recentTotal >= ENOUGH;
    const total = recent ? score.recentTotal : score.total;
    if (total < ENOUGH) continue;
    const share = (recent ? score.recentCorrect : score.correct) / total;
    if (share < 1 && (weakest === null || share < weakest.share)) {
      weakest = { section: score.section, share };
    }
  }
  return weakest
    ? { section: weakest.section, percent: Math.round(weakest.share * 100) }
    : null;
}
