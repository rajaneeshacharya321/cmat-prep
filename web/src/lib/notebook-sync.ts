// Merging this browser's mistake notebook with the account's copy (t239). Pure;
// the Supabase calls are in notebook-sync-client.ts.
import {
  type Done,
  type Mistake,
  parseDone,
  parseNotebook,
} from "./mistake-notebook";

export type Book = { entries: Mistake[]; done: Done };

// Far above the number of questions there are, and inside the database's size cap.
export const BOOK_KEEP = 1000;

export function toBook(data: unknown): Book {
  const book = (data ?? {}) as { entries?: unknown; done?: unknown };
  return {
    entries: parseNotebook(JSON.stringify(book.entries ?? [])),
    done: parseDone(JSON.stringify(book.done ?? {})),
  };
}

const stamp = (entry: Mistake) =>
  Number.isFinite(entry.seen) ? (entry.seen as number) : 0;

// The later change of each question wins. A question finished at or after its
// last change stays finished.
export function mergeBooks(a: Book, b: Book): Book {
  const byId = new Map<string, Mistake>();
  for (const entry of [...a.entries, ...b.entries]) {
    const held = byId.get(entry.id);
    const newer =
      !held ||
      stamp(entry) > stamp(held) ||
      (stamp(entry) === stamp(held) && entry.dueAt > held.dueAt);
    if (newer) byId.set(entry.id, entry);
  }
  const done = new Map(Object.entries(a.done));
  for (const [id, at] of Object.entries(b.done)) {
    done.set(id, Math.max(at, done.get(id) ?? at));
  }
  for (const [id, at] of done) {
    const entry = byId.get(id);
    if (!entry) continue;
    if (at >= stamp(entry)) byId.delete(id);
    else done.delete(id);
  }
  return {
    entries: [...byId.values()]
      .sort((x, y) => stamp(y) - stamp(x) || x.id.localeCompare(y.id))
      .slice(0, BOOK_KEEP),
    done: Object.fromEntries(
      [...done]
        .sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0]))
        .slice(0, BOOK_KEEP),
    ),
  };
}

// Order and key order do not matter: the database hands jsonb back reordered.
export function sameBook(a: Book, b: Book): boolean {
  const line = (book: Book) =>
    JSON.stringify([
      book.entries
        .map((e) => [e.id, e.category, e.misses, e.step, e.dueAt, stamp(e)])
        .sort(),
      Object.entries(book.done).sort(),
    ]);
  return line(a) === line(b);
}
