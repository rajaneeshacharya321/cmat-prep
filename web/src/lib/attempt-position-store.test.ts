// @vitest-environment node
import { describe, expect, it } from "vitest";

import {
  readAttemptPosition,
  removeAttemptPosition,
  writeAttemptPosition,
  type PositionStore,
} from "./attempt-position-store";
import { PERSONAL_PREFIXES, removeAttemptCopies } from "./browser-owner";

const ATTEMPT = "11111111-1111-4111-8111-111111111111";
const CLIENT = "22222222-2222-4222-8222-222222222222";

function memory(): PositionStore & { values: Map<string, string> } {
  const values = new Map<string, string>();
  return {
    values,
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key),
  };
}

describe("per-tab attempt position storage", () => {
  it("round-trips a pending cursor without sharing it with another client", () => {
    const store = memory();
    writeAttemptPosition(store, ATTEMPT, CLIENT, 12, true);
    expect(readAttemptPosition(store, ATTEMPT, CLIENT)).toEqual({
      position: 12,
      pending: true,
    });
    expect(
      readAttemptPosition(
        store,
        ATTEMPT,
        "33333333-3333-4333-8333-333333333333",
      ),
    ).toBeNull();
  });

  it("stores an acknowledged position as canonical", () => {
    const store = memory();
    writeAttemptPosition(store, ATTEMPT, CLIENT, 3, false);
    expect(readAttemptPosition(store, ATTEMPT, CLIENT)).toEqual({
      position: 3,
      pending: false,
    });
  });

  it("ignores malformed values and invalid identities or positions", () => {
    const store = memory();
    writeAttemptPosition(store, ATTEMPT, CLIENT, -1, true);
    expect(readAttemptPosition(store, ATTEMPT, CLIENT)).toBeNull();
    store.setItem(
      `cmat-position:${encodeURIComponent(ATTEMPT)}:${CLIENT}`,
      "{",
    );
    expect(readAttemptPosition(store, ATTEMPT, CLIENT)).toBeNull();
    store.setItem(
      `cmat-position:${encodeURIComponent(ATTEMPT)}:${CLIENT}`,
      JSON.stringify({ position: 10_000, pending: true }),
    );
    expect(readAttemptPosition(store, ATTEMPT, CLIENT)).toBeNull();
  });

  it("clears per-tab cursor and attempt snapshots when browser ownership changes", () => {
    const values = new Map<string, string>([
      ["cmat-position:attempt:client", "cursor"],
      ["cmat-attempt-view:v1:attempt:client", "snapshot"],
      ["unrelated-setting", "keep"],
    ]);
    const storage = {
      get length() {
        return values.size;
      },
      key: (index: number) => [...values.keys()][index] ?? null,
      removeItem: (key: string) => void values.delete(key),
    };
    expect(PERSONAL_PREFIXES).toContain("cmat-position:");
    expect(PERSONAL_PREFIXES).toContain("cmat-attempt-view:v1:");
    removeAttemptCopies(storage);
    expect([...values.keys()]).toEqual(["unrelated-setting"]);
  });

  it("removes only the selected tab's cursor", () => {
    const store = memory();
    const other = "33333333-3333-4333-8333-333333333333";
    writeAttemptPosition(store, ATTEMPT, CLIENT, 1, false);
    writeAttemptPosition(store, ATTEMPT, other, 2, true);
    removeAttemptPosition(store, ATTEMPT, CLIENT);
    expect(readAttemptPosition(store, ATTEMPT, CLIENT)).toBeNull();
    expect(readAttemptPosition(store, ATTEMPT, other)).toEqual({
      position: 2,
      pending: true,
    });
  });
});
