// Two tabs on one test (t382, found in T-379): both numbered a change "1", so
// the database kept one and dropped the other while answering saved:true, and
// each tab's browser copy of unsent answers replaced the other's.
import { describe, expect, it } from "vitest";

import { createAttemptClient, type FetchLike } from "./attempt-client";
import { mergeUnsent, readUnsent, type KeyStore } from "./pending-store";

const view = {
  id: "a1",
  test: "t",
  title: "T",
  status: "in_progress",
  startedAt: "2026-12-24T00:00:00Z",
  endsAt: "2026-12-24T01:30:00Z",
  serverNow: "2026-12-24T00:00:00Z",
  result: null,
  questions: [0, 1].map((position) => ({
    position,
    section: "verbal",
    stem: "?",
    options: ["a", "b", "c", "d"],
    chosen: null,
    flagged: false,
    seq: 0,
  })),
};

const fetch: FetchLike = async () => ({ status: 200, json: async () => view });

const memory = (): KeyStore => {
  const held = new Map<string, string>();
  return {
    getItem: (key) => held.get(key) ?? null,
    setItem: (key, value) => void held.set(key, value),
    removeItem: (key) => void held.delete(key),
  };
};

describe("two tabs on one test", () => {
  it("number a later tick higher than an earlier one in the other tab", async () => {
    let clock = 1_000;
    const tab = () => createAttemptClient({ fetch, seqFloor: () => clock });
    const first = tab();
    const second = tab();
    await first.resume("a1");
    await second.resume("a1");
    first.answer(0, 1, false);
    clock = 2_000;
    second.answer(0, 2, false);
    expect(second.changes[0].seq).toBeGreaterThan(first.changes[0].seq);
    // Still above its own last number when the clock has not moved.
    second.answer(0, 3, false);
    expect(second.changes[0].seq).toBe(2_001);
  });

  // The screen re-sends the current choice every second to record time spent.
  it("do not let an idle tab's timing update outrank a newer answer", async () => {
    let clock = 1_000;
    const tab = () => createAttemptClient({ fetch, seqFloor: () => clock });
    const idle = tab();
    const busy = tab();
    await idle.resume("a1");
    await busy.resume("a1");
    idle.answer(0, 1, false);
    clock = 2_000;
    busy.answer(0, 2, false);
    clock = 9_000;
    idle.answer(0, 1, false, undefined, 8);
    expect(idle.changes[0].seq).toBeLessThan(busy.changes[0].seq);
    // A real change in the idle tab is the newest again.
    idle.answer(0, 3, false, undefined, 9);
    expect(idle.changes[0].seq).toBe(9_000);
    // A flag change is also a real edit and receives the clock floor.
    clock = 10_000;
    idle.answer(0, 3, true, undefined, 10);
    expect(idle.changes[0].seq).toBe(10_000);
    // A later time-only tick still advances locally, not to the wall clock.
    clock = 20_000;
    idle.answer(0, 3, true, undefined, 11);
    expect(idle.changes[0].seq).toBe(10_001);
  });

  it("keep each other's unsent answers in the browser", () => {
    const store = memory();
    const change = (position: number, chosen: number, seq: number) => ({
      position,
      chosen,
      flagged: false,
      seq,
    });
    mergeUnsent(store, "a1", [change(0, 1, 10)]);
    mergeUnsent(store, "a1", [change(1, 2, 20)]);
    mergeUnsent(store, "a1", [change(1, 3, 15)]);
    expect(readUnsent(store, "a1")).toEqual([
      change(0, 1, 10),
      change(1, 2, 20),
    ]);
  });
});
