// @vitest-environment node
// The browser attempt client against a fake fetch that answers like the routes.
import { describe, expect, it } from "vitest";

import {
  AttemptError,
  createAttemptClient,
  type FetchLike,
} from "./attempt-client";

const ID = "11111111-1111-4111-8111-111111111111";

const question = (position: number, over: Record<string, unknown> = {}) => ({
  position,
  section: "verbal",
  stem: `Question ${position}`,
  options: ["a", "b", "c", "d"],
  chosen: null,
  flagged: false,
  seq: 0,
  ...over,
});

const open = (over: Record<string, unknown> = {}) => ({
  id: ID,
  test: "sample",
  title: "Sample",
  status: "in_progress",
  startedAt: "2026-12-16T10:00:00Z",
  endsAt: "2026-12-16T10:10:00Z",
  serverNow: "2026-12-16T10:00:00Z",
  questions: [question(0), question(1)],
  result: null,
  ...over,
});

const over = () =>
  open({
    status: "submitted",
    result: {
      score: 1,
      correct: 1,
      wrong: 0,
      blank: 1,
      sections: { verbal: { total: 2, correct: 1, wrong: 0, blank: 1 } },
      submittedAt: "2026-12-16T10:05:00Z",
    },
    questions: [question(0, { correct: 1 }), question(1, { correct: 2 })],
  });

type Call = { url: string; method?: string; body?: unknown };
type Reply = { status: number; body: unknown } | "throw";

function fake(replies: Reply[]) {
  const calls: Call[] = [];
  const fetchLike: FetchLike = async (url, init) => {
    calls.push({
      url,
      method: init?.method,
      body: init?.body ? JSON.parse(init.body) : undefined,
    });
    const next = replies.shift();
    if (next === undefined) throw new Error("unexpected call " + url);
    if (next === "throw") throw new TypeError("offline");
    return { status: next.status, json: async () => next.body };
  };
  return { calls, fetchLike };
}

const ok = (body: unknown): Reply => ({ status: 200, body });

describe("start and resume", () => {
  it("starts with the slug and exposes the view", async () => {
    const { calls, fetchLike } = fake([ok(open())]);
    const client = createAttemptClient({ fetch: fetchLike });
    const view = await client.start("sample");
    expect(calls[0]).toEqual({
      url: "/api/attempts",
      method: "POST",
      body: { slug: "sample" },
    });
    expect(view.id).toBe(ID);
    expect(client.questions).toHaveLength(2);
  });

  it("resumes by id with a GET", async () => {
    const { calls, fetchLike } = fake([ok(open())]);
    const client = createAttemptClient({ fetch: fetchLike });
    await client.resume(ID);
    expect(calls[0]).toMatchObject({
      url: `/api/attempts/${ID}`,
      method: "GET",
    });
  });

  it("refuses a reply that is not an attempt", async () => {
    const { fetchLike } = fake([ok({ hello: "world" })]);
    const client = createAttemptClient({ fetch: fetchLike });
    await expect(client.start("sample")).rejects.toMatchObject({
      code: "server_error",
    });
  });

  it("refuses an open attempt that carries a key", async () => {
    const leaky = open({ questions: [question(0, { correct: 1 })] });
    const { fetchLike } = fake([ok(leaky)]);
    const client = createAttemptClient({ fetch: fetchLike });
    await expect(client.start("sample")).rejects.toBeInstanceOf(AttemptError);
  });
});

describe("errors", () => {
  it.each([
    [503, "accounts_off", false],
    [401, "not_signed_in", false],
    [404, "not_found", false],
    [400, "bad_input", false],
    [502, "server_error", true],
  ])("maps %i to %s", async (status, code, retryable) => {
    const { fetchLike } = fake([{ status, body: { error: code } }]);
    const client = createAttemptClient({ fetch: fetchLike });
    const error = await client.start("sample").catch((e) => e);
    expect(error).toBeInstanceOf(AttemptError);
    expect(error.code).toBe(code);
    expect(error.retryable).toBe(retryable);
  });

  it("calls a dropped connection a retryable network error", async () => {
    const { fetchLike } = fake(["throw"]);
    const client = createAttemptClient({ fetch: fetchLike });
    const error = await client.start("sample").catch((e) => e);
    expect(error.code).toBe("network");
    expect(error.retryable).toBe(true);
  });

  it("treats an unknown error body as a server error", async () => {
    const { fetchLike } = fake([{ status: 500, body: "<html>" }]);
    const client = createAttemptClient({ fetch: fetchLike });
    const error = await client.start("sample").catch((e) => e);
    expect(error.code).toBe("server_error");
  });
});

describe("answers", () => {
  async function started(replies: Reply[]) {
    const f = fake([ok(open()), ...replies]);
    const client = createAttemptClient({ fetch: f.fetchLike });
    await client.start("sample");
    return { client, calls: f.calls };
  }

  it("shows an unsent answer at once and counts it", async () => {
    const { client } = await started([]);
    client.answer(0, 2, false);
    expect(client.questions[0]).toMatchObject({ chosen: 2, seq: 1 });
    expect(client.unsaved).toBe(1);
  });

  it("sends only the newest change per question, in order", async () => {
    const { client, calls } = await started([
      ok({ saved: true, status: "in_progress" }),
    ]);
    client.answer(1, 0, false);
    client.answer(0, 3, true);
    client.answer(1, 2, false);
    expect(await client.flush()).toBe(true);
    expect(calls[1].url).toBe(`/api/attempts/${ID}/answers`);
    expect(calls[1].body).toEqual({
      answers: [
        { position: 0, chosen: 3, flagged: true, seq: 2 },
        { position: 1, chosen: 2, flagged: false, seq: 3 },
      ],
    });
    expect(client.unsaved).toBe(0);
  });

  it("sends the typed number of a numeric question and leaves it out otherwise", async () => {
    const { client, calls } = await started([
      ok({ saved: true, status: "in_progress" }),
    ]);
    client.answer(0, 3, false);
    client.answer(1, null, false, 7.2);
    expect(await client.flush()).toBe(true);
    expect(calls[1].body).toEqual({
      answers: [
        { position: 0, chosen: 3, flagged: false, seq: 1 },
        { position: 1, chosen: null, number: 7.2, flagged: false, seq: 2 },
      ],
    });
  });

  it("sends cumulative seconds and preserves them on later answer changes", async () => {
    const { client, calls } = await started([
      ok({ saved: true, status: "in_progress" }),
    ]);
    client.answer(0, 1, false, undefined, 18);
    client.answer(0, 2, true);
    expect(await client.flush()).toBe(true);
    expect(calls[1].body).toEqual({
      answers: [
        {
          position: 0,
          chosen: 2,
          flagged: true,
          secondsSpent: 18,
          seq: 2,
        },
      ],
    });
  });
  it("makes no call when nothing waits", async () => {
    const { client, calls } = await started([]);
    expect(await client.flush()).toBe(true);
    expect(calls).toHaveLength(1);
  });

  it("keeps the answers after a failed save and sends them next time", async () => {
    const { client, calls } = await started([
      "throw",
      ok({ saved: true, status: "in_progress" }),
    ]);
    client.answer(0, 1, false);
    await expect(client.flush()).rejects.toMatchObject({ code: "network" });
    expect(client.unsaved).toBe(1);
    expect(await client.flush()).toBe(true);
    expect(calls[2].body).toEqual({
      answers: [{ position: 0, chosen: 1, flagged: false, seq: 1 }],
    });
    expect(client.unsaved).toBe(0);
  });

  it("keeps a question changed while its save was on the way", async () => {
    const f = fake([ok(open())]);
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const slow: FetchLike = async (url, init) => {
      if (url.endsWith("/answers")) {
        await gate;
        return {
          status: 200,
          json: async () => ({ saved: true, status: "in_progress" }),
        };
      }
      return f.fetchLike(url, init);
    };
    const client = createAttemptClient({ fetch: slow });
    await client.start("sample");
    client.answer(0, 1, false);
    const sending = client.flush();
    client.answer(0, 2, false);
    release();
    await sending;
    expect(client.unsaved).toBe(1);
    expect(client.questions[0].chosen).toBe(2);
  });

  it("reports false when the attempt ended while saving", async () => {
    const { client } = await started([ok({ saved: false, status: "expired" })]);
    client.answer(0, 1, false);
    expect(await client.flush()).toBe(false);
  });

  it("puts unsent changes on top of a refreshed view", async () => {
    const { client } = await started([
      ok(
        open({ questions: [question(0, { chosen: 1, seq: 4 }), question(1)] }),
      ),
    ]);
    client.answer(1, 3, false);
    await client.refresh();
    expect(client.questions[0]).toMatchObject({ chosen: 1, seq: 4 });
    expect(client.questions[1]).toMatchObject({ chosen: 3 });
  });

  it("does not restore answer fields that conflict with the question kind", async () => {
    const numeric = { ...question(1), options: [], kind: "numeric" };
    const f = fake([ok(open({ questions: [question(0), numeric] }))]);
    const client = createAttemptClient({ fetch: f.fetchLike });
    await client.resume(ID);
    client.restore([
      { position: 0, chosen: 1, flagged: false, seq: 1 },
      { position: 0, chosen: null, number: 2.5, flagged: false, seq: 2 },
      { position: 1, chosen: 2, flagged: false, seq: 1 },
      { position: 1, chosen: null, number: 7.2, flagged: false, seq: 2 },
    ]);
    expect(client.changes).toEqual([
      { position: 0, chosen: 1, flagged: false, seq: 1 },
      { position: 1, chosen: null, number: 7.2, flagged: false, seq: 2 },
    ]);
  });
});

describe("the clock", () => {
  it("counts from the server time, not the device clock", async () => {
    let device = Date.parse("2026-12-16T09:00:00Z");
    const { fetchLike } = fake([ok(open())]);
    const client = createAttemptClient({ fetch: fetchLike, now: () => device });
    await client.start("sample");
    expect(client.secondsLeft()).toBe(600);
    device += 125_000;
    expect(client.secondsLeft()).toBe(475);
    device += 10_000_000;
    expect(client.secondsLeft()).toBe(0);
  });
});

describe("submit", () => {
  it("flushes first, then submits and returns the result", async () => {
    const f = fake([
      ok(open()),
      ok({ saved: true, status: "in_progress" }),
      ok(over()),
    ]);
    const client = createAttemptClient({ fetch: f.fetchLike });
    await client.start("sample");
    client.answer(0, 1, false);
    const view = await client.submit();
    expect(f.calls.map((c) => c.url)).toEqual([
      "/api/attempts",
      `/api/attempts/${ID}/answers`,
      `/api/attempts/${ID}/submit`,
    ]);
    expect(view.status).toBe("submitted");
    expect(view.result?.correct).toBe(1);
    expect(client.unsaved).toBe(0);
  });

  it("does not submit when the last save failed for a retryable reason", async () => {
    const f = fake([ok(open()), "throw"]);
    const client = createAttemptClient({ fetch: f.fetchLike });
    await client.start("sample");
    client.answer(0, 1, false);
    await expect(client.submit()).rejects.toMatchObject({ code: "network" });
    expect(f.calls).toHaveLength(2);
    expect(client.unsaved).toBe(1);
  });

  it("still submits when the attempt is already over", async () => {
    const f = fake([
      ok(open()),
      ok({ saved: false, status: "expired" }),
      ok(over()),
    ]);
    const client = createAttemptClient({ fetch: f.fetchLike });
    await client.start("sample");
    client.answer(0, 1, false);
    const view = await client.submit();
    expect(view.result).not.toBeNull();
  });

  it("stops when the student is signed out", async () => {
    const f = fake([
      ok(open()),
      { status: 401, body: { error: "not_signed_in" } },
    ]);
    const client = createAttemptClient({ fetch: f.fetchLike });
    await client.start("sample");
    client.answer(0, 1, false);
    await expect(client.submit()).rejects.toMatchObject({
      code: "not_signed_in",
    });
  });
});

describe("before an attempt exists", () => {
  it("refuses to answer", () => {
    const client = createAttemptClient({ fetch: fake([]).fetchLike });
    expect(() => client.answer(0, 1, false)).toThrow(/no attempt/);
    expect(client.questions).toEqual([]);
    expect(client.secondsLeft()).toBe(0);
  });
});
