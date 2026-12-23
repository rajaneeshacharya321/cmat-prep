// Readiness range v1 (T-074, part): the share of recent practice questions
// answered right, as a range. It is not a predicted exam score, and it says how
// much data is still missing instead of showing a number too early.
import type { Sheet } from "./desk";

export const READY_MIN_SHEETS = 3;
export const READY_MIN_QUESTIONS = 50;
// Only the latest sheets count. The list is newest first.
export const READY_LAST_SHEETS = 10;
// 90% Wilson score interval.
const Z = 1.645;

export type Readiness =
  | { ready: false; needSheets: number; needQuestions: number }
  | {
      ready: true;
      low: number;
      high: number;
      sheets: number;
      questions: number;
    };

// Blank answers count as wrong, as in the sheet's score.
function usable(sheet: Sheet): boolean {
  return (
    Number.isInteger(sheet.total) &&
    Number.isInteger(sheet.score) &&
    sheet.total > 0 &&
    sheet.score >= 0 &&
    sheet.score <= sheet.total
  );
}

export function readiness(sheets: readonly Sheet[]): Readiness {
  const recent = sheets.filter(usable).slice(0, READY_LAST_SHEETS);
  const questions = recent.reduce((sum, sheet) => sum + sheet.total, 0);
  const needSheets = Math.max(0, READY_MIN_SHEETS - recent.length);
  const needQuestions = Math.max(0, READY_MIN_QUESTIONS - questions);
  if (needSheets > 0 || needQuestions > 0) {
    return { ready: false, needSheets, needQuestions };
  }
  const share = recent.reduce((sum, sheet) => sum + sheet.score, 0) / questions;
  const spread = (Z * Z) / questions;
  const centre = (share + spread / 2) / (1 + spread);
  const half =
    (Z *
      Math.sqrt((share * (1 - share)) / questions + spread / (4 * questions))) /
    (1 + spread);
  return {
    ready: true,
    low: Math.max(0, Math.floor((centre - half) * 100)),
    high: Math.min(100, Math.ceil((centre + half) * 100)),
    sheets: recent.length,
    questions,
  };
}
