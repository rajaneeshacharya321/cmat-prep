import { describe, expect, it } from "vitest";
import { createAttemptClient, type FetchLike } from "./attempt-client";

const ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const CLIENT = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

const open = () => ({
  id: ID,
  test: "sample",
  title: "Sample",
  status: "in_progress",
  startedAt: "2026-12-24T10:00:00.000Z",
  endsAt: "2026-12-24T11:00:00.000Z",
  serverNow: "2026-12-24T10:00:00.000Z",
  questions: [
    {
      position: 0,
      section: "Maths",
      stem: "Two and two?",
      options: ["3", "4", "5", "6"],
      chosen: null,
      number: null,
      flagged: false,
      seq: 0,
      revision: 0,
    },
  ],
  result: null,
});

const response = (status: number, body: unknown) => ({
  status,
  json: async () => body,
});

describe("operation retry identity", () => {
  it("persists an explicit conflict reapply and its base revision across reload", async () => {
    let answerCalls = 0;
    const fetch: FetchLike = async (input, init) => {
      if (input === "/api/attempts") return response(200, open());
      if (input.endsWith("/answers")) {
        answerCalls++;
        const change = JSON.parse(init?.body ?? "{}").answers[0];
        if (answerCalls === 1) {
          return response(200, {
            saved: false,
            status: "in_progress",
            accepted: [],
            conflicts: [
              {
                position: 0,
                seq: change.seq,
                operationId: change.operationId,
                revision: 1,
                currentSeq: 1,
                chosen: 2,
                number: null,
                flagged: false,
                secondsSpent: null,
              },
            ],
          });
        }
        return response(200, {
          saved: true,
          status: "in_progress",
          accepted: [
            {
              position: 0,
              seq: change.seq,
              operationId: change.operationId,
              acceptedRevision: 2,
              revision: 2,
              currentSeq: 2,
              chosen: 1,
              number: null,
              flagged: false,
              secondsSpent: null,
            },
          ],
          conflicts: [],
        });
      }
      return response(404, { error: "not_found" });
    };
    let client = createAttemptClient({ fetch, clientId: CLIENT });
    await client.start("sample");
    client.answer(0, 1, false);
    expect(await client.flush()).toBe(true);
    const conflictedOperation = client.changes[0]?.operationId;
    expect(client.reapplyLocalAnswer(0)).toBe(true);
    const rebased = client.changes[0];
    expect(rebased.baseRevision).toBe(1);
    expect(rebased.operationId).not.toBe(conflictedOperation);
    const persisted = client.changes;
    client.dispose();

    client = createAttemptClient({ fetch, clientId: CLIENT });
    await client.start("sample");
    client.restore(persisted);
    expect(client.changes[0].baseRevision).toBe(1);
    expect(client.changes[0].operationId).toBe(rebased.operationId);
    expect(await client.flush()).toBe(true);
    expect(client.unsaved).toBe(0);
    client.dispose();
  });

  it("reuses the same operation ID after a lost response", async () => {
    let answerCalls = 0;
    const operationIds: string[] = [];
    const fetch: FetchLike = async (input, init) => {
      if (input === "/api/attempts") return response(200, open());
      if (input.endsWith("/answers")) {
        answerCalls++;
        const change = JSON.parse(init?.body ?? "{}").answers[0];
        operationIds.push(change.operationId);
        if (answerCalls === 1) {
          // The server accepted the operation, but its response was lost.
          return response(502, { error: "server_error" });
        }
        return response(200, {
          saved: true,
          status: "in_progress",
          accepted: [
            {
              position: change.position,
              seq: change.seq,
              operationId: change.operationId,
              acceptedRevision: 1,
              revision: 1,
              chosen: 1,
              number: null,
              flagged: false,
              secondsSpent: null,
            },
          ],
          conflicts: [],
        });
      }
      return response(404, { error: "not_found" });
    };
    const client = createAttemptClient({ fetch, clientId: CLIENT });
    await client.start("sample");
    client.answer(0, 1, false);
    await expect(client.flush()).rejects.toMatchObject({
      code: "server_error",
    });
    const pendingOperation = client.changes[0]?.operationId;
    expect(pendingOperation).toBeTruthy();
    expect(await client.flush()).toBe(true);
    expect(operationIds).toHaveLength(2);
    expect(operationIds[1]).toBe(operationIds[0]);
    expect(client.unsaved).toBe(0);
    client.dispose();
  });

  it("retains an in-flight operation when a newer edit arrives before a lost response", async () => {
    let client!: ReturnType<typeof createAttemptClient>;
    let answerCalls = 0;
    let serverRevision = 0;
    let serverChosen: number | null = null;
    const operationIds: string[] = [];
    const baseRevisions: number[] = [];
    const fetch: FetchLike = async (input, init) => {
      if (input === "/api/attempts") return response(200, open());
      if (input.endsWith("/answers")) {
        answerCalls++;
        const change = JSON.parse(init?.body ?? "{}").answers[0];
        operationIds.push(change.operationId);
        baseRevisions.push(change.baseRevision);
        if (answerCalls === 1) {
          serverRevision = 1;
          serverChosen = 1;
          // This second edit must not replace the operation already in flight.
          client.answer(0, 3, false);
          serverRevision = 2;
          serverChosen = 2;
          return response(502, { error: "server_error" });
        }
        if (answerCalls === 2) {
          // The original operation was accepted before its response was lost.
          return response(200, {
            saved: true,
            status: "in_progress",
            accepted: [
              {
                position: 0,
                seq: change.seq,
                operationId: change.operationId,
                acceptedRevision: 1,
                revision: serverRevision,
                currentSeq: 1,
                chosen: serverChosen,
                number: null,
                flagged: false,
                secondsSpent: null,
              },
            ],
            conflicts: [],
          });
        }
        return response(200, {
          saved: false,
          status: "in_progress",
          accepted: [],
          conflicts: [
            {
              position: 0,
              seq: change.seq,
              operationId: change.operationId,
              revision: serverRevision,
              currentSeq: 1,
              chosen: serverChosen,
              number: null,
              flagged: false,
              secondsSpent: null,
            },
          ],
        });
      }
      return response(404, { error: "not_found" });
    };
    client = createAttemptClient({ fetch, clientId: CLIENT });
    await client.start("sample");
    client.answer(0, 1, false);
    await expect(client.flush()).rejects.toMatchObject({
      code: "server_error",
    });
    expect(client.changes).toHaveLength(2);
    expect(client.changes[0].inFlight).toBe(true);
    expect(client.changes[1].inFlight).toBeUndefined();
    const persisted = client.changes;
    client.dispose();

    // Reload with the same tab identity and restore both the sent operation
    // and the newer unsent edit from its local queue.
    client = createAttemptClient({ fetch, clientId: CLIENT });
    await client.start("sample");
    client.restore(persisted);
    expect(client.changes).toHaveLength(2);
    expect(client.changes[0].inFlight).toBe(true);

    await client.flush();
    expect(client.changes).toHaveLength(1);
    expect(client.changes[0].baseRevision).toBe(0);
    await client.flush();
    expect(operationIds[1]).toBe(operationIds[0]);
    expect(baseRevisions).toEqual([0, 0, 0]);
    expect(client.conflicts).toMatchObject([
      { position: 0, revision: 2, chosen: 2 },
    ]);
    client.dispose();
  });

  it("does not rebase a newer local edit over a later device revision", async () => {
    let answerCalls = 0;
    let serverRevision = 0;
    let serverChosen: number | null = null;
    const sentBaseRevisions: number[] = [];
    const fetch: FetchLike = async (input, init) => {
      if (input === "/api/attempts") return response(200, open());
      if (input.endsWith("/answers")) {
        answerCalls++;
        const change = JSON.parse(init?.body ?? "{}").answers[0];
        sentBaseRevisions.push(change.baseRevision);
        if (answerCalls === 1) {
          // First operation is accepted at revision 1.
          serverRevision = 1;
          serverChosen = 1;
          // A newer local edit is made while that request is in flight.
          client.answer(0, 3, false);
          // Another device then advances the canonical answer to revision 2.
          serverRevision = 2;
          serverChosen = 2;
          return response(200, {
            saved: true,
            status: "in_progress",
            accepted: [
              {
                position: 0,
                seq: change.seq,
                operationId: change.operationId,
                acceptedRevision: 1,
                revision: serverRevision,
                chosen: serverChosen,
                number: null,
                flagged: false,
                secondsSpent: null,
              },
            ],
            conflicts: [],
          });
        }
        if (change.baseRevision !== serverRevision) {
          return response(200, {
            saved: false,
            status: "in_progress",
            accepted: [],
            conflicts: [
              {
                position: 0,
                seq: change.seq,
                operationId: change.operationId,
                revision: serverRevision,
                chosen: serverChosen,
                number: null,
                flagged: false,
                secondsSpent: null,
              },
            ],
          });
        }
        serverRevision++;
        serverChosen = change.chosen;
        return response(200, {
          saved: true,
          status: "in_progress",
          accepted: [
            {
              position: 0,
              seq: change.seq,
              operationId: change.operationId,
              acceptedRevision: serverRevision,
              revision: serverRevision,
              chosen: serverChosen,
              number: null,
              flagged: false,
              secondsSpent: null,
            },
          ],
          conflicts: [],
        });
      }
      return response(404, { error: "not_found" });
    };
    const client = createAttemptClient({ fetch, clientId: CLIENT });
    await client.start("sample");
    client.answer(0, 1, false);
    expect(await client.flush()).toBe(true);
    expect(client.unsaved).toBe(1);
    expect(await client.flush()).toBe(true);
    expect(sentBaseRevisions).toEqual([0, 0]);
    expect(client.conflicts).toMatchObject([
      { position: 0, revision: 2, chosen: 2 },
    ]);
    expect(client.unsaved).toBe(1);
    client.dispose();
  });
});
