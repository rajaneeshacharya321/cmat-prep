import { describe, expect, it } from "vitest";

import { pickPractice } from "./practice-pick";

const pool = [
  { id: "m1", category: "math" },
  { id: "m2", category: "math" },
  { id: "m3", category: "math" },
  { id: "e1", category: "english" },
  { id: "e2", category: "english" },
];
const ids = (items: { id: string }[]) => items.map((item) => item.id);

describe("pickPractice", () => {
  it("keeps to the topic", () => {
    const set = pickPractice(pool, { kind: "topic", category: "english" }, 10);
    expect(ids(set).sort()).toEqual(["e1", "e2"]);
  });

  it("alternates categories in a mixed set", () => {
    const set = pickPractice(pool, { kind: "mixed" }, 4);
    expect(set.filter((item) => item.category === "english")).toHaveLength(2);
  });

  it("gives every question once when asked for more than there are", () => {
    const set = pickPractice(pool, { kind: "mixed" }, 50);
    expect(ids(set).sort()).toEqual(["e1", "e2", "m1", "m2", "m3"]);
  });

  it("keeps the order of mistake ids and skips unknown or repeated ones", () => {
    const set = pickPractice(
      pool,
      { kind: "mistakes", ids: ["m3", "gone", "e1", "m3", "m1"] },
      2,
    );
    expect(ids(set)).toEqual(["m3", "e1"]);
  });

  it("returns nothing for a count of zero or less, or an empty pool", () => {
    expect(pickPractice(pool, { kind: "mixed" }, 0)).toEqual([]);
    expect(pickPractice(pool, { kind: "mixed" }, -1)).toEqual([]);
    expect(pickPractice([], { kind: "bookmarks", ids: ["m1"] }, 5)).toEqual([]);
  });

  it("uses each ID at most once in a small topic pool", () => {
    const duplicates = [...pool, { id: "e1", category: "english" }];
    const set = pickPractice(
      duplicates,
      { kind: "topic", category: "english" },
      10,
    );
    expect(ids(set).sort()).toEqual(["e1", "e2"]);
  });

  it("returns no questions for an absent topic or fractional count", () => {
    expect(
      pickPractice(pool, { kind: "topic", category: "absent" }, 10),
    ).toEqual([]);
    expect(pickPractice(pool, { kind: "mixed" }, 1.5)).toEqual([]);
  });

  it("does not change the pool", () => {
    const before = ids(pool);
    pickPractice(pool, { kind: "mixed" }, 5);
    expect(ids(pool)).toEqual(before);
  });
});
