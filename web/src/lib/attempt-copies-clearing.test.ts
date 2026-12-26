import { describe, expect, it } from "vitest";

import { removeAttemptCopies } from "./browser-owner";

function store(keys: string[]) {
  const items = [...keys];
  return {
    items,
    get length() {
      return items.length;
    },
    key: (i: number) => items[i] ?? null,
    removeItem: (key: string) => {
      const at = items.indexOf(key);
      if (at >= 0) items.splice(at, 1);
    },
  };
}

describe("unsent exam answers", () => {
  it("are all removed, neighbours included, and nothing else", () => {
    const box = store([
      "cmat-unsent:a",
      "cmat-queue:a:1",
      "cmat-queue:a:2",
      "cmat-sound",
      "other",
    ]);
    removeAttemptCopies(box);
    expect(box.items).toEqual(["cmat-sound", "other"]);
  });

  it("does nothing with a store that cannot list its keys", () => {
    expect(() => removeAttemptCopies({ removeItem: () => {} })).not.toThrow();
  });
});
