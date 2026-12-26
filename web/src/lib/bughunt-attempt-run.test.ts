// Bug hunt (t117): after a successful save the client still held the old view, so
// a saved tick vanished from `questions`, and the next change to that question
// reused its seq. The database keeps only a higher seq, so it was thrown away.
import { describe, expect, it } from "vitest";

import { createAttemptClient, type FetchLike } from "./attempt-client";

const view = {
  id: "a1",
  test: "t",
  title: "T",
  status: "in_progress",
  startedAt: "2026-12-22T00:00:00Z",
  endsAt: "2026-12-22T01:30:00Z",
  serverNow: "2026-12-22T00:00:00Z",
  result: null,
  questions: [0, 1].map((position) => ({
    position,
    section: "verbal",
    stem: "?",
    options: ["a", "b", "c", "d"],
    chosen: null,
    flagged: false,
    seq: 0,
    revision: 0,
  })),
};

type Sent = { position: number; chosen: number | null; seq: number };

function server(whileSaving: () => void = () => {}) {
  const saves: (Sent & Record<string, unknown>)[][] = [];
  const revisions = new Map<number, number>();
  const fetch: FetchLike = async (input, init) => {
    let body: unknown = view;
    if (input.endsWith("/answers")) {
      const answers = JSON.parse(init?.body ?? "{}").answers as (Sent & {
        baseRevision: number;
        clientId: string;
      })[];
      saves.push(answers);
      if (saves.length === 1) whileSaving();
      const accepted = answers.map((answer) => {
        const revision = (revisions.get(answer.position) ?? 0) + 1;
        revisions.set(answer.position, revision);
        return { position: answer.position, seq: answer.seq, revision };
      });
      body = { saved: true, status: "in_progress", accepted, conflicts: [] };
    }
    if (input.endsWith("/submit")) {
      const result = {
        score: 0,
        correct: 0,
        wrong: 0,
        blank: 2,
        sections: {},
        submittedAt: view.serverNow,
      };
      body = { ...view, status: "submitted", result };
    }
    return { status: 200, json: async () => body };
  };
  return { fetch, saves };
}

describe("saved answers", () => {
  it("stay on screen, and a later change gets a higher seq", async () => {
    const { fetch, saves } = server();
    const client = createAttemptClient({
      fetch,
      clientId: "22222222-2222-4222-8222-222222222222",
    });
    await client.start("t");
    client.answer(0, 1, false);
    await client.flush();
    expect(client.questions[0]).toMatchObject({ chosen: 1, seq: 1 });
    client.answer(0, 2, false);
    await client.flush();
    expect(saves[1]).toMatchObject([
      {
        position: 0,
        chosen: 2,
        flagged: false,
        seq: 2,
        baseRevision: 1,
      },
    ]);
  });

  it("include one made while submit was saving", async () => {
    let tickLate = () => {};
    const { fetch, saves } = server(() => tickLate());
    const client = createAttemptClient({
      fetch,
      clientId: "22222222-2222-4222-8222-222222222222",
    });
    await client.start("t");
    tickLate = () => client.answer(1, 3, false);
    client.answer(0, 1, false);
    await client.submit();
    expect(saves.map((sent) => sent.map((c) => c.position))).toEqual([
      [0],
      [1],
    ]);
  });
});
