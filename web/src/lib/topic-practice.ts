import type { Sheet } from "./desk";
import { categoryResults, weakestCategory } from "./desk";

const PREFIX = "Practice: ";

export function isPractice(sheet: Sheet): boolean {
  return sheet.name?.startsWith(PREFIX) ?? false;
}

export function practiceSheet(
  category: string,
  right: number,
  total: number,
  at: number,
): Sheet {
  return {
    at,
    score: right,
    total,
    answered: total,
    weakest: right < total ? category : null,
    parts: [{ category, right, total }],
    name: `${PREFIX}${category}`,
  };
}

// A completed topic or mixed run, preserving the result of each category.
export function practiceRunSheet(
  label: string,
  items: readonly { category: string; answer: number }[],
  answers: readonly (number | null)[],
  at: number,
): Sheet {
  const score = items.reduce(
    (right, item, index) => right + (answers[index] === item.answer ? 1 : 0),
    0,
  );
  return {
    at,
    score,
    total: items.length,
    answered: answers.length,
    weakest: weakestCategory(items, answers),
    parts: categoryResults(items, answers),
    name: `${PREFIX}${label}`,
  };
}
