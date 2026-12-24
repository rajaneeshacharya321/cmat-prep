// The mistake notebook (T-072): questions answered wrong or left blank come
// back for review, further apart each time they are answered right.

export type Mistake = {
  id: string;
  category: string;
  // How many times it was answered wrong or left blank.
  misses: number;
  // How many due reviews in a row went right.
  step: number;
  dueAt: number;
  // When this record was last changed, so two devices can be merged.
  seen?: number;
};

export type Answered = { id: string; category: string; correct: boolean };

const DAY = 86_400_000;
// Days until the next review at each step. A starting guess, to be tuned.
export const REVIEW_DAYS = [1, 3, 7, 14] as const;

// The notebook after one submitted sheet. The input is not changed.
export function recordAnswers(
  notebook: readonly Mistake[],
  answers: readonly Answered[],
  now: number,
): Mistake[] {
  const byId = new Map(notebook.map((entry) => [entry.id, entry]));
  for (const { id, category, correct } of answers) {
    const entry = byId.get(id);
    if (!correct) {
      byId.set(id, {
        id,
        category,
        misses: (entry?.misses ?? 0) + 1,
        step: 0,
        dueAt: now + REVIEW_DAYS[0] * DAY,
      });
    } else if (entry && now >= entry.dueAt) {
      // A right answer before the due time proves little, so it is ignored.
      const step = entry.step + 1;
      if (step >= REVIEW_DAYS.length) byId.delete(id);
      else {
        byId.set(id, { ...entry, step, dueAt: now + REVIEW_DAYS[step] * DAY });
      }
    }
  }
  return Array.from(byId.values());
}

// What to review now: the longest overdue first, then the most missed.
export function dueMistakes(
  notebook: readonly Mistake[],
  now: number,
  limit = Infinity,
): Mistake[] {
  return notebook
    .filter((entry) => entry.dueAt <= now)
    .sort((a, b) => a.dueAt - b.dueAt || b.misses - a.misses)
    .slice(0, limit);
}

function isMistake(value: unknown): value is Mistake {
  if (typeof value !== "object" || value === null) return false;
  const { id, category, misses, step, dueAt } = value as Record<
    string,
    unknown
  >;
  return (
    typeof id === "string" &&
    typeof category === "string" &&
    Number.isFinite(misses) &&
    typeof step === "number" &&
    Number.isInteger(step) &&
    step >= 0 &&
    step < REVIEW_DAYS.length &&
    typeof dueAt === "number" &&
    // A time a Date can hold, so the desk can say which day it is.
    !Number.isNaN(new Date(dueAt).getTime())
  );
}

// A broken store or a bad record is left out instead of breaking the page.
export function parseNotebook(raw: string | null): Mistake[] {
  try {
    const list: unknown = JSON.parse(raw ?? "[]");
    return Array.isArray(list) ? list.filter(isMistake) : [];
  } catch {
    return [];
  }
}

export const MISTAKES_KEY = "cmat-mistakes";
// Questions reviewed to the end, with when: an older copy on another device
// must not bring them back.
export const MISTAKES_DONE_KEY = "cmat-mistakes-done";
export type Done = Record<string, number>;

export function parseDone(raw: string | null): Done {
  try {
    const data: unknown = JSON.parse(raw ?? "{}");
    if (typeof data !== "object" || data === null) return {};
    return Object.fromEntries(
      Object.entries(data).filter(([, at]) => Number.isFinite(at)),
    ) as Done;
  } catch {
    return {};
  }
}
// Fired on this page when the notebook changes; other tabs send "storage".
export const MISTAKES_EVENT = "cmat:mistakes";

// The notebook as it is stored, for a store snapshot.
export function readMistakesRaw(): string {
  try {
    return localStorage.getItem(MISTAKES_KEY) ?? "[]";
  } catch {
    return "[]";
  }
}

export function watchMistakes(onChange: () => void): () => void {
  window.addEventListener(MISTAKES_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(MISTAKES_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

// Adds one sheet to the saved notebook. True when it was kept.
export function saveAnswers(
  answers: readonly Answered[],
  now: number,
): boolean {
  try {
    const book = parseNotebook(localStorage.getItem(MISTAKES_KEY));
    const before = new Set(book);
    // Records the sheet changed are new objects; stamp those.
    const next = recordAnswers(book, answers, now).map((entry) =>
      before.has(entry) ? entry : { ...entry, seen: now },
    );
    const kept = new Set(next.map((entry) => entry.id));
    const done = parseDone(localStorage.getItem(MISTAKES_DONE_KEY));
    for (const { id } of book) if (!kept.has(id)) done[id] = now;
    for (const id of kept) delete done[id];
    localStorage.setItem(MISTAKES_DONE_KEY, JSON.stringify(done));
    localStorage.setItem(MISTAKES_KEY, JSON.stringify(next));
    // No window in the unit tests.
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event(MISTAKES_EVENT));
    }
    return true;
  } catch {
    // Storage is blocked or full: the notebook is not kept.
    return false;
  }
}
