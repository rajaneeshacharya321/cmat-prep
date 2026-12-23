import { afterEach, describe, expect, it, vi } from "vitest";

import {
  dueMistakes,
  type Mistake,
  parseNotebook,
  recordAnswers,
  REVIEW_DAYS,
  saveAnswers,
} from "./mistake-notebook";

const DAY = 86_400_000;
const wrong = { id: "q1", category: "verbal", correct: false };
const right = { ...wrong, correct: true };

describe("mistake notebook", () => {
  it("adds a miss, due the next day", () => {
    const [entry] = recordAnswers([], [wrong], 0);
    expect(entry).toEqual({
      id: "q1",
      category: "verbal",
      misses: 1,
      step: 0,
      dueAt: DAY,
    });
  });

  it("ignores a right answer for an unknown or not yet due question", () => {
    expect(recordAnswers([], [right], 0)).toEqual([]);
    const book = recordAnswers([], [wrong], 0);
    expect(recordAnswers(book, [right], DAY - 1)).toEqual(book);
  });

  it("moves up on due right answers, then drops the question", () => {
    let book = recordAnswers([], [wrong], 0);
    for (let step = 1; step < REVIEW_DAYS.length; step += 1) {
      const now = book[0].dueAt;
      book = recordAnswers(book, [right], now);
      expect(book[0].step).toBe(step);
      expect(book[0].dueAt).toBe(now + REVIEW_DAYS[step] * DAY);
    }
    expect(recordAnswers(book, [right], book[0].dueAt)).toEqual([]);
  });

  it("sends a missed question back to the first step", () => {
    let book = recordAnswers([], [wrong], 0);
    book = recordAnswers(book, [right], DAY);
    book = recordAnswers(book, [wrong], 2 * DAY);
    expect(book[0]).toMatchObject({ misses: 2, step: 0, dueAt: 3 * DAY });
  });

  it("lists what is due, most overdue then most missed, up to the limit", () => {
    const entry = (id: string, dueAt: number, misses = 1): Mistake => ({
      id,
      category: "verbal",
      misses,
      step: 0,
      dueAt,
    });
    const book = [entry("late", 9), entry("a", 1), entry("b", 1, 3)];
    expect(dueMistakes(book, 5).map((item) => item.id)).toEqual(["b", "a"]);
    expect(dueMistakes(book, 9, 1).map((item) => item.id)).toEqual(["b"]);
  });

  it("drops a record whose due time is no date", () => {
    const good = recordAnswers([], [wrong], 0)[0];
    const raw = `[${["1e999", "9e15", "-9e15"]
      .map((dueAt) => JSON.stringify(good).replace(`${DAY}`, dueAt))
      .join(",")}]`;
    expect(parseNotebook(raw)).toEqual([]);
  });

  it("survives a broken store", () => {
    const good = recordAnswers([], [wrong], 0);
    const bad = { ...good[0], step: 9 };
    expect(parseNotebook(JSON.stringify([...good, bad, null]))).toEqual(good);
    expect(parseNotebook("{")).toEqual([]);
    expect(parseNotebook(null)).toEqual([]);
  });
});

describe("saved notebook", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("keeps answers between sheets", () => {
    const store = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => store.set(key, value),
    });
    expect(saveAnswers([wrong], 0)).toBe(true);
    expect(saveAnswers([wrong], 1)).toBe(true);
    expect(parseNotebook(store.get("cmat-mistakes") ?? null)[0].misses).toBe(2);
  });

  it("says so when storage is blocked", () => {
    vi.stubGlobal("localStorage", undefined);
    expect(saveAnswers([wrong], 0)).toBe(false);
  });
});
