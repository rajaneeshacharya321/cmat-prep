import { DAILY_GOAL } from "./desk";
import { judge, type Verdict } from "./mistake-practice";
import { pickPractice } from "./practice-pick";
import type { SavedQuestion } from "./saved-questions-api";

type Bookmark = { questionId: string };

export type SavedPick = {
  id: string;
  category: "Saved";
  answer: number;
  question: SavedQuestion;
};

// Only loaded text for ids in this user's bookmark list can enter the pool.
// The endpoint itself returns questions from finished attempts only.
export function savedPracticePool(
  bookmarks: readonly Bookmark[],
  texts: Readonly<Record<string, SavedQuestion>>,
): SavedPick[] {
  const seen = new Set<string>();
  const pool: SavedPick[] = [];
  for (const bookmark of bookmarks) {
    const id = bookmark.questionId;
    if (seen.has(id)) continue;
    seen.add(id);
    const question = texts[id];
    if (!question || question.questionId !== id) continue;
    const answer =
      question.kind === "numeric" ? question.correctNumber : question.correct;
    if (answer === null || answer === undefined || !Number.isFinite(answer)) {
      continue;
    }
    pool.push({ id, category: "Saved", answer, question });
  }
  return pool;
}

export function pickSavedPractice(
  bookmarks: readonly Bookmark[],
  texts: Readonly<Record<string, SavedQuestion>>,
  count = DAILY_GOAL,
): SavedPick[] {
  const pool = savedPracticePool(bookmarks, texts);
  return pickPractice(
    pool,
    {
      kind: "bookmarks",
      ids: bookmarks.map((bookmark) => bookmark.questionId),
    },
    count,
  );
}

export function judgeSavedQuestion(
  question: SavedQuestion,
  picked: number | null,
  typed: string,
): Verdict {
  return judge(question, picked, typed);
}
