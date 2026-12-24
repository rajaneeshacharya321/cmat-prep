import type { SupabaseClient } from "@supabase/supabase-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  MISTAKES_DONE_KEY,
  MISTAKES_KEY,
  type Mistake,
  saveAnswers,
} from "./mistake-notebook";
import { mergeBooks, sameBook, toBook } from "./notebook-sync";
import { syncNotebook } from "./notebook-sync-client";
import { stubBrowser } from "./test-support";

const entry = (id: string, seen: number, step = 0): Mistake => ({
  id,
  category: "Verbal",
  misses: 1,
  step,
  dueAt: seen + 10,
  seen,
});
const book = (entries: Mistake[], done = {}) => ({ entries, done });
const DAY = 86_400_000;

describe("merging two notebooks", () => {
  it("keeps every question, the later change of each", () => {
    const merged = mergeBooks(
      book([entry("a", 5, 1), entry("b", 1)]),
      book([entry("a", 3), entry("c", 2)]),
    );
    expect(merged.entries.map((e) => [e.id, e.step])).toEqual([
      ["a", 1],
      ["c", 0],
      ["b", 0],
    ]);
  });

  it("does not bring a finished question back, unless it was missed again", () => {
    const finished = book([], { a: 5 });
    expect(mergeBooks(book([entry("a", 4)]), finished)).toEqual(finished);
    expect(mergeBooks(finished, book([entry("a", 6)]))).toEqual(
      book([entry("a", 6)]),
    );
  });

  it("does not depend on which side comes first", () => {
    const x = book([entry("a", 2), entry("b", 9)], { c: 1 });
    const y = book([entry("a", 7)], { b: 9 });
    expect(sameBook(mergeBooks(x, y), mergeBooks(y, x))).toBe(true);
  });

  it("drops damaged data", () => {
    expect(toBook({ entries: [{ id: 1 }], done: { a: "x" } })).toEqual(
      book([]),
    );
    expect(toBook("nonsense")).toEqual(book([]));
  });
});

describe("saving a sheet for sync", () => {
  let items: Map<string, string>;
  beforeEach(() => {
    items = stubBrowser();
  });
  afterEach(() => vi.unstubAllGlobals());
  const read = (key: string) => JSON.parse(items.get(key) ?? "null");
  const answer = (correct: boolean) => [
    { id: "a", category: "Verbal", correct },
  ];

  it("stamps what changed and remembers what was finished", () => {
    saveAnswers(answer(false), 1000);
    expect(read(MISTAKES_KEY)[0].seen).toBe(1000);
    for (let i = 1; i <= 4; i++) saveAnswers(answer(true), i * 30 * DAY);
    expect(read(MISTAKES_KEY)).toEqual([]);
    expect(read(MISTAKES_DONE_KEY)).toEqual({ a: 120 * DAY });
    saveAnswers(answer(false), 130 * DAY);
    expect(read(MISTAKES_DONE_KEY)).toEqual({});
  });

  function account(row: unknown, failRead = false) {
    const sent: { book: unknown }[] = [];
    const client = {
      from: () => ({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({
              data: failRead ? null : row,
              error: failRead ? new Error("no table") : null,
            }),
          }),
        }),
        upsert: async (value: { book: unknown }) => {
          sent.push(value);
          return { error: null };
        },
      }),
    };
    return { client: client as unknown as SupabaseClient, sent };
  }

  it("brings the account's notebook here and sends the union back", async () => {
    items.set(MISTAKES_KEY, JSON.stringify([entry("a", 2)]));
    const { client, sent } = account({ book: book([entry("b", 3)]) });
    await syncNotebook(client, "u");
    expect(read(MISTAKES_KEY).map((e: Mistake) => e.id)).toEqual(["b", "a"]);
    expect(sent).toHaveLength(1);
  });

  it("sends nothing when both agree or there is nothing", async () => {
    const empty = account(null);
    await syncNotebook(empty.client, "u");
    expect(empty.sent).toEqual([]);
    items.set(MISTAKES_KEY, JSON.stringify([entry("a", 2)]));
    const same = account({ book: book([entry("a", 2)]) });
    await syncNotebook(same.client, "u");
    expect(same.sent).toEqual([]);
  });

  it("changes nothing when the database cannot answer", async () => {
    items.set(MISTAKES_KEY, "[]");
    const { client, sent } = account(null, true);
    await syncNotebook(client, "u");
    expect(sent).toEqual([]);
  });
});
