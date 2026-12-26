import { describe, expect, it } from "vitest";
import { createAttemptClient } from "./attempt-client";
import { type KeyStore, readUnsent, writeUnsent } from "./pending-store";

function memory(): KeyStore & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return {
    map,
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => void map.set(key, value),
    removeItem: (key) => void map.delete(key),
  };
}

const change = { position: 0, chosen: 2, flagged: false, seq: 3 };
const CLIENT = "22222222-2222-4222-8222-222222222222";

describe("unsent answers", () => {
  it("keeps them per attempt and forgets them when all are sent", () => {
    const store = memory();
    writeUnsent(store, "a", [change]);
    expect(readUnsent(store, "a")).toEqual([change]);
    expect(readUnsent(store, "b")).toEqual([]);
    writeUnsent(store, "a", []);
    expect(store.map.size).toBe(0);
  });

  it("drops anything that is not an answer", () => {
    const store = memory();
    store.setItem("cmat-unsent:a", "not json");
    expect(readUnsent(store, "a")).toEqual([]);
    store.setItem(
      "cmat-unsent:a",
      JSON.stringify([
        change,
        { position: -1 },
        { ...change, chosen: 9 },
        { ...change, position: 10_000 },
        { ...change, seq: Number.MAX_SAFE_INTEGER + 1 },
        { ...change, number: 1e15 },
        { ...change, number: 1e100 },
        { ...change, secondsSpent: 1.5 },
        5,
      ]),
    );
    expect(readUnsent(store, "a")).toEqual([change]);
  });

  it("keeps numeric answers inside the database's exclusive bounds", () => {
    const store = memory();
    const valid = { ...change, number: -999_999_999_999_999.5 };
    writeUnsent(store, "a", [valid]);
    expect(readUnsent(store, "a")).toEqual([valid]);
  });

  it("keeps valid cumulative timing and drops out-of-range seconds", () => {
    const store = memory();
    const timed = { ...change, secondsSpent: 42 };
    writeUnsent(store, "a", [
      timed,
      { ...timed, position: 1, secondsSpent: 21_601 },
    ]);
    expect(readUnsent(store, "a")).toEqual([timed]);
  });

  it("never throws when storage is blocked or missing", () => {
    const blocked = () => {
      throw new Error("blocked");
    };
    const store = { getItem: blocked, setItem: blocked, removeItem: blocked };
    for (const each of [store, null]) {
      expect(readUnsent(each, "a")).toEqual([]);
      expect(() => writeUnsent(each, "a", [change])).not.toThrow();
    }
  });

  it("is put back only where it is newer than the server's answer", async () => {
    const question = (position: number, seq: number) => ({
      position,
      section: "s",
      stem: "q",
      options: ["a", "b", "c", "d"],
      chosen: null,
      flagged: false,
      seq,
    });
    const view = {
      id: "a",
      test: "t",
      title: "T",
      status: "in_progress",
      startedAt: "2026-12-24T00:00:00Z",
      endsAt: "2026-12-24T01:00:00Z",
      serverNow: "2026-12-24T00:00:00Z",
      questions: [question(0, 1), question(1, 9)],
      result: null,
    };
    const client = createAttemptClient({
      fetch: async () => ({ status: 200, json: async () => view }),
      clientId: CLIENT,
    });
    await client.resume("a");
    client.restore([
      change,
      { ...change, position: 1 },
      { ...change, position: 7 },
    ]);
    expect(client.changes).toMatchObject([
      {
        ...change,
        baseRevision: 0,
        clientId: CLIENT,
      },
    ]);
    expect(client.questions[0].chosen).toBe(2);
  });
});
