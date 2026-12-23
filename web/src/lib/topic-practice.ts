// A short practice set on the plan's topic of the day (T-073), and the sheet
// it leaves on the desk.
import type { Sheet } from "./desk";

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
