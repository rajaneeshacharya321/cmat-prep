import { describe, expect, it } from "vitest";
import {
  acknowledgeClientQueue,
  claimTabClientId,
  listClientQueues,
  mergeIndependentQueues,
  migrateLegacyQueue,
  readClientQueue,
  writeClientQueue,
  type QueueStore,
} from "./client-queues";
import { readUnsent, writeUnsent } from "./pending-store";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const OP_A = "33333333-3333-4333-8333-333333333331";
const OP_A2 = "33333333-3333-4333-8333-333333333332";
const OP_B = "33333333-3333-4333-8333-333333333333";

function memory(): QueueStore {
  const values = new Map<string, string>();
  return {
    get length() {
      return values.size;
    },
    key: (i) => [...values.keys()][i] ?? null,
    getItem: (k) => values.get(k) ?? null,
    setItem: (k, v) => {
      values.set(k, v);
    },
    removeItem: (k) => {
      values.delete(k);
    },
  };
}

const answer = (
  chosen: number,
  clientId: string,
  seq = 1,
  operationId = clientId === A ? OP_A : OP_B,
  position = 0,
) => ({
  position,
  chosen,
  flagged: false,
  seq,
  baseRevision: 0,
  clientId,
  operationId,
});

const buses = new Map<string, Set<FakeChannel>>();
class FakeChannel {
  onmessage: ((event: { data: unknown }) => void) | null = null;
  private readonly listeners: Set<FakeChannel>;

  constructor(name: string) {
    const listeners = buses.get(name) ?? new Set<FakeChannel>();
    listeners.add(this);
    buses.set(name, listeners);
    this.listeners = listeners;
  }

  postMessage(message: unknown) {
    for (const listener of this.listeners) {
      if (listener !== this) {
        queueMicrotask(() => listener.onmessage?.({ data: message }));
      }
    }
  }

  close() {
    this.listeners.delete(this);
  }
}

const flushMessages = async () =>
  new Promise<void>((resolve) => setTimeout(resolve, 0));

describe("per-client queues", () => {
  it("acknowledges only the exact operation on the owning client", () => {
    const store = memory();
    const newer = answer(2, A, 2, OP_A2);
    writeClientQueue(store, "attempt", A, [newer]);
    writeClientQueue(store, "attempt", B, [answer(3, B)]);
    acknowledgeClientQueue(store, "attempt", A, [
      { position: 0, seq: 1, operationId: OP_A },
    ]);
    expect(readClientQueue(store, "attempt", A)).toEqual([newer]);
    acknowledgeClientQueue(store, "attempt", A, [
      { position: 0, seq: 2, operationId: OP_A2 },
    ]);
    expect(readClientQueue(store, "attempt", A)).toEqual([]);
    expect(readClientQueue(store, "attempt", B)).toEqual([answer(3, B)]);
  });

  it("preserves simultaneous edits to the same position independently", () => {
    const store = memory();
    const a = answer(1, A);
    const b = answer(2, B);
    writeClientQueue(store, "attempt", A, [a]);
    writeClientQueue(store, "attempt", B, [b]);
    expect(listClientQueues(store, "attempt")).toEqual([
      { client: A, changes: [a] },
      { client: B, changes: [b] },
    ]);
    writeClientQueue(store, "attempt", A, []);
    expect(readClientQueue(store, "attempt", B)).toEqual([b]);
    expect(listClientQueues(store, "other")).toEqual([]);
  });

  it("merges independent question positions but keeps overlapping queues separate", () => {
    const own = [answer(1, A, 1, OP_A, 0)];
    const independent = {
      client: B,
      changes: [answer(2, B, 1, OP_B, 1)],
    };
    const overlapping = {
      client: "44444444-4444-4444-8444-444444444444",
      changes: [
        answer(
          3,
          "44444444-4444-4444-8444-444444444444",
          1,
          "55555555-5555-4555-8555-555555555555",
          0,
        ),
      ],
    };
    expect(mergeIndependentQueues(own, [independent, overlapping])).toEqual({
      changes: [...own, ...independent.changes],
      recoveries: [overlapping],
      mergedClients: [B],
    });
  });

  it("persists an in-flight operation beside a newer unsent edit", () => {
    const store = memory();
    const sent = { ...answer(1, A), inFlight: true };
    const newer = answer(2, A, 2, OP_A2);
    writeClientQueue(store, "attempt", A, [sent, newer]);
    expect(readClientQueue(store, "attempt", A)).toEqual([sent, newer]);
  });

  it("isolates two duplicated tabs sharing localStorage", async () => {
    const store = memory();
    const firstSession = memory();
    const secondSession = memory();
    firstSession.setItem("cmat-client-id:attempt", A);
    secondSession.setItem("cmat-client-id:attempt", A);
    const first = await claimTabClientId("attempt", {
      session: firstSession,
      channelFactory: (name) => new FakeChannel(name),
      randomId: () => "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      wait: flushMessages,
    });
    const ids = [
      "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
      B,
      "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
    ];
    const second = await claimTabClientId("attempt", {
      session: secondSession,
      channelFactory: (name) => new FakeChannel(name),
      randomId: () => ids.shift()!,
      wait: flushMessages,
    });
    expect(first.clientId).toBe(A);
    expect(second.clientId).toBe(B);
    const firstChange = answer(1, first.clientId);
    const secondChange = answer(2, second.clientId);
    writeClientQueue(store, "attempt", first.clientId, [firstChange]);
    writeClientQueue(store, "attempt", second.clientId, [secondChange]);
    acknowledgeClientQueue(store, "attempt", first.clientId, [
      {
        position: 0,
        seq: 1,
        operationId: firstChange.operationId,
      },
    ]);
    expect(readClientQueue(store, "attempt", first.clientId)).toEqual([]);
    expect(readClientQueue(store, "attempt", second.clientId)).toEqual([
      secondChange,
    ]);
    first.release();
    second.release();
  });

  it("migrates a legacy shared queue without losing its original operation identity", () => {
    const store = memory();
    const legacy = answer(1, A);
    writeUnsent(store, "attempt", [legacy]);
    expect(migrateLegacyQueue(store, "attempt", B)).toEqual([legacy]);
    expect(readClientQueue(store, "attempt", B)).toEqual([legacy]);
    expect(readUnsent(store, "attempt")).toEqual([]);
  });

  it("keeps a tab identity across reloads but gives a duplicated tab a fresh identity", async () => {
    const firstSession = memory();
    firstSession.setItem("cmat-client-id:attempt", A);
    const firstIds = ["aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"];
    const first = await claimTabClientId("attempt", {
      session: firstSession,
      channelFactory: (name) => new FakeChannel(name),
      randomId: () =>
        firstIds.shift() ?? "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      wait: flushMessages,
    });
    expect(first.clientId).toBe(A);

    // A duplicated tab receives a copy of sessionStorage, including A.
    const duplicateSession = memory();
    duplicateSession.setItem("cmat-client-id:attempt", A);
    const duplicateIds = [
      "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
      B,
      "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
    ];
    const duplicate = await claimTabClientId("attempt", {
      session: duplicateSession,
      channelFactory: (name) => new FakeChannel(name),
      randomId: () => duplicateIds.shift()!,
      wait: flushMessages,
    });
    expect(duplicate.clientId).toBe(B);
    expect(first.clientId).toBe(A);

    first.release();
    duplicate.release();
    const reload = await claimTabClientId("attempt", {
      session: duplicateSession,
      channelFactory: (name) => new FakeChannel(name),
      randomId: () => "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
      wait: flushMessages,
    });
    expect(reload.clientId).toBe(B);
    reload.release();
  });

  it("treats blocked browser storage as unavailable", () => {
    const blocked = {
      get length(): number {
        throw new Error("storage denied");
      },
      key: () => {
        throw new Error("storage denied");
      },
      getItem: () => {
        throw new Error("storage denied");
      },
      setItem: () => {
        throw new Error("storage denied");
      },
      removeItem: () => {
        throw new Error("storage denied");
      },
    } as unknown as QueueStore;
    expect(readClientQueue(blocked, "attempt", A)).toEqual([]);
    expect(listClientQueues(blocked, "attempt")).toEqual([]);
    expect(migrateLegacyQueue(blocked, "attempt", A)).toEqual([]);
    writeClientQueue(blocked, "attempt", A, [answer(1, A)]);
    acknowledgeClientQueue(blocked, "attempt", A, [
      { position: 0, seq: 1, operationId: OP_A },
    ]);
  });

  it("ignores invalid identities, operation IDs and unavailable storage", () => {
    const store = memory();
    writeClientQueue(store, "attempt", "bad", [answer(1, A)]);
    writeClientQueue(store, "attempt", A, [
      { ...answer(1, A), operationId: "not-a-uuid" },
    ]);
    expect(listClientQueues(store, "attempt")).toEqual([]);
    expect(readClientQueue(null, "attempt", A)).toEqual([]);
    expect(listClientQueues(null, "attempt")).toEqual([]);
  });
});
