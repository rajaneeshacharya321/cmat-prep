// @vitest-environment node
// The attempt calls, first against a client that fails in the ways the
// database does, then end to end: the real migrations in PGlite behind the same
// functions the routes call, as a student, a stranger and a latecomer.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { PGlite } from "@electric-sql/pglite";
import type { SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import {
  getAttempt,
  readAnswers,
  saveAnswers,
  setAttemptPosition,
  startAttempt,
  submitAttempt,
} from "./attempts-api";

const ALICE = "00000000-0000-0000-0000-00000000000a";
const BOB = "00000000-0000-0000-0000-00000000000b";
const TEST = "10000000-0000-0000-0000-000000000001";
const GONE = "20000000-0000-0000-0000-000000000002";
const OP = "40000000-0000-4000-8000-000000000001";

// A client whose rpc always answers with the given result.
function answering(result: {
  data?: unknown;
  error?: { message: string; code?: string };
}) {
  return {
    rpc: async () => ({
      data: result.data ?? null,
      error: result.error ?? null,
    }),
  } as unknown as SupabaseClient;
}

const body = (result: { status: number; body: unknown }) =>
  result.body as Record<string, unknown>;

describe("what the routes check before asking the database", () => {
  it("refuses a test name that is not a slug", async () => {
    const supabase = answering({});
    for (const slug of [undefined, 5, "", "A B", "../x", "x".repeat(81)]) {
      expect((await startAttempt(supabase, slug)).status).toBe(400);
    }
  });

  it("answers 404 for an id that is not a uuid", async () => {
    const supabase = answering({});
    expect((await getAttempt(supabase, "1")).status).toBe(404);
    expect((await submitAttempt(supabase, "1; drop")).status).toBe(404);
    expect((await saveAnswers(supabase, "1", { answers: [] })).status).toBe(
      404,
    );
    expect(
      (await setAttemptPosition(supabase, "1", { position: 0 })).status,
    ).toBe(404);
  });

  it("validates a bounded position and drops unrelated request fields", async () => {
    const calls: unknown[][] = [];
    const supabase = {
      rpc: async (...args: unknown[]) => {
        calls.push(args);
        return { data: { id: "x" }, error: null };
      },
    } as unknown as SupabaseClient;
    for (const body of [
      null,
      {},
      { position: -1 },
      { position: 1.5 },
      { position: 10_000 },
      { position: "2" },
    ]) {
      expect((await setAttemptPosition(supabase, GONE, body)).status).toBe(400);
    }
    expect(
      await setAttemptPosition(supabase, GONE, {
        position: 2,
        userId: BOB,
        score: 999,
      }),
    ).toEqual({ status: 502, body: { error: "server_error" } });
    expect(calls).toEqual([
      ["set_attempt_position", { p_id: GONE, p_position: 2 }],
    ]);
  });

  it("reads a list of answers and nothing else", () => {
    const good = {
      position: 0,
      chosen: 2,
      flagged: false,
      seq: 1,
      baseRevision: 0,
      clientId: GONE,
      operationId: OP,
    };
    expect(
      readAnswers({ answers: [good, { ...good, chosen: null }] }),
    ).toHaveLength(2);
    expect(readAnswers({ answers: [] })).toEqual([]);
    for (const bad of [
      null,
      "x",
      {},
      { answers: "x" },
      { answers: [null] },
      { answers: [{ ...good, position: -1 }] },
      { answers: [{ ...good, position: 1.5 }] },
      { answers: [{ ...good, chosen: 4 }] },
      { answers: [{ ...good, chosen: "1" }] },
      { answers: [{ ...good, flagged: "yes" }] },
      { answers: [{ ...good, seq: -1 }] },
      { answers: Array.from({ length: 501 }, () => good) },
    ]) {
      expect(readAnswers(bad)).toBeNull();
    }
  });

  it("drops extra fields from an answer", () => {
    const sent = readAnswers({
      answers: [
        {
          position: 0,
          chosen: 1,
          flagged: true,
          seq: 2,
          score: 99,
          baseRevision: 0,
          clientId: GONE,
          operationId: OP,
        },
      ],
    });
    expect(sent).toEqual([
      {
        position: 0,
        chosen: 1,
        flagged: true,
        seq: 2,
        baseRevision: 0,
        clientId: GONE,
        operationId: OP,
      },
    ]);
  });

  it("accepts bounded cumulative question time and rejects invalid values", () => {
    expect(
      readAnswers({
        answers: [
          {
            position: 0,
            chosen: 1,
            flagged: false,
            seq: 1,
            secondsSpent: 30,
            baseRevision: 0,
            clientId: GONE,
            operationId: OP,
          },
        ],
      }),
    ).toEqual([
      {
        position: 0,
        chosen: 1,
        flagged: false,
        seq: 1,
        secondsSpent: 30,
        baseRevision: 0,
        clientId: GONE,
        operationId: OP,
      },
    ]);
    for (const secondsSpent of [-1, 21_601, 1.5, "30"]) {
      expect(
        readAnswers({
          answers: [
            { position: 0, chosen: 1, flagged: false, seq: 1, secondsSpent },
          ],
        }),
      ).toBeNull();
    }
  });
});

describe("what the database says", () => {
  const ask = (message: string) =>
    startAttempt(answering({ error: { message } }), "mock-1");

  it("is turned into a status", async () => {
    expect(await ask("not_signed_in")).toEqual({
      status: 401,
      body: { error: "not_signed_in" },
    });
    expect((await ask("not_found")).status).toBe(404);
    expect((await ask("bad_input")).status).toBe(400);
    expect((await ask("P0001: not_found")).status).toBe(404);
  });

  it("is a 401 when Postgres refuses a signed-out caller", async () => {
    // Real Supabase: the error carries the code. PGlite: only the words.
    const byCode = startAttempt(
      answering({ error: { message: "denied", code: "42501" } }),
      "mock-1",
    );
    expect(await byCode).toEqual({
      status: 401,
      body: { error: "not_signed_in" },
    });
    expect(
      (await ask("permission denied for function start_attempt")).status,
    ).toBe(401);
  });

  it("is hidden when it is something else", async () => {
    const result = await ask("connection to server at db.secret.host failed");
    expect(result).toEqual({ status: 502, body: { error: "server_error" } });
  });

  it("is not trusted to send an attempt", async () => {
    const result = await startAttempt(
      answering({ data: { id: "x" } }),
      "mock-1",
    );
    expect(result.status).toBe(502);
  });
});

// --- end to end -------------------------------------------------------------

const folder = fileURLToPath(
  new URL("../../../supabase/migrations/", import.meta.url),
);
let db: PGlite;
let user: string | null = null;

const SQL: Record<string, string> = {
  start_attempt: "select public.start_attempt($1) as out",
  get_attempt: "select public.get_attempt($1) as out",
  submit_attempt: "select public.submit_attempt($1) as out",
  save_answers: "select public.save_answers($1, $2::jsonb) as out",
  set_attempt_position:
    "select public.set_attempt_position($1, $2::int) as out",
};

// The Supabase client as the routes see it: rpc runs the function as `user`.
const client = {
  rpc: async (name: string, args: Record<string, unknown>) => {
    const params = Object.values(args).map((value) =>
      typeof value === "string" ? value : JSON.stringify(value),
    );
    await db.query("select set_config('test.uid', $1, false)", [user ?? ""]);
    await db.exec(`set role ${user ? "authenticated" : "anon"}`);
    try {
      const { rows } = await db.query<{ out: unknown }>(SQL[name], params);
      return { data: rows[0]?.out ?? null, error: null };
    } catch (error) {
      return { data: null, error: { message: (error as Error).message } };
    } finally {
      await db.exec("reset role");
    }
  },
} as unknown as SupabaseClient;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon;
    create role authenticated;
    create schema auth;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable
      as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    grant usage on schema auth, public to anon, authenticated;
    grant execute on function auth.uid() to anon, authenticated;
    alter default privileges in schema public grant all on tables to anon, authenticated;
    alter default privileges in schema public grant execute on functions to anon, authenticated;
    insert into auth.users values ('${ALICE}'), ('${BOB}');
  `);
  for (const name of readdirSync(folder)
    .filter((f) => f.endsWith(".sql"))
    .sort()) {
    await db.exec(readFileSync(join(folder, name), "utf8"));
  }
}, 60_000);

afterAll(async () => {
  await db?.close();
});

beforeEach(async () => {
  user = ALICE;
  await db.exec(`
    truncate public.tests cascade;
    insert into public.tests values ('${TEST}', 'mock-1', 'Mock 1', 90, 1, 0.25, true);
    insert into public.test_questions
      select '${TEST}', n, 'QA-' || n, case when n < 2 then 'verbal' else 'logical' end,
        'stem ' || n, '["a","b","c","d"]' from generate_series(0, 3) n;
    insert into public.answer_keys
      select '${TEST}', n, n, '{"why":"secret"}' from generate_series(0, 3) n;
  `);
});

const mark = (position: number, chosen: number | null, seq: number) => ({
  position,
  chosen,
  flagged: false,
  seq,
  baseRevision: 0,
  clientId: GONE,
  operationId: `50000000-0000-4000-8000-${String(position * 10000 + seq + 1).padStart(12, "0")}`,
});

describe("a whole attempt through the route functions", () => {
  it("shares a validated current position through the authenticated attempt view", async () => {
    const started = await startAttempt(client, "mock-1");
    const id = body(started).id as string;
    expect(body(started)).toMatchObject({
      currentPosition: 0,
      positionRevision: 0,
    });

    const moved = await setAttemptPosition(client, id, { position: 2 });
    expect(moved.status).toBe(200);
    expect(body(moved)).toMatchObject({
      status: "in_progress",
      currentPosition: 2,
      positionRevision: 1,
    });
    expect(JSON.stringify(moved.body)).not.toMatch(
      /secret|"correct"|explanation/,
    );

    const refreshed = await getAttempt(client, id);
    expect(body(refreshed)).toMatchObject({
      currentPosition: 2,
      positionRevision: 1,
    });
    expect(
      (await setAttemptPosition(client, id, { position: 40 })).status,
    ).toBe(400);

    user = BOB;
    expect((await setAttemptPosition(client, id, { position: 3 })).status).toBe(
      404,
    );
    user = ALICE;
    expect(body(await getAttempt(client, id)).currentPosition).toBe(2);
  });

  it("does not move the cursor after submit and expires before accepting a late move", async () => {
    const id = body(await startAttempt(client, "mock-1")).id as string;
    await setAttemptPosition(client, id, { position: 1 });
    await submitAttempt(client, id);
    const closed = await setAttemptPosition(client, id, { position: 3 });
    expect(body(closed)).toMatchObject({
      status: "submitted",
      currentPosition: 1,
    });

    const second = body(await startAttempt(client, "mock-1")).id as string;
    await db.query(
      "update public.attempts set ends_at = now() - interval '10 minutes' where id = $1",
      [second],
    );
    const expired = await setAttemptPosition(client, second, { position: 2 });
    expect(body(expired)).toMatchObject({
      status: "expired",
      currentPosition: 0,
    });
  });

  it("starts, saves, submits and shows the review with the score", async () => {
    const started = await startAttempt(client, "mock-1");
    expect(started.status).toBe(200);
    const id = body(started).id as string;
    // Nothing that gives the answers away while the test is open.
    expect(JSON.stringify(started.body)).not.toMatch(
      /secret|"correct"|explanation/,
    );

    // Two right, one wrong, one left blank.
    const saved = await saveAnswers(client, id, {
      answers: [mark(0, 0, 1), mark(1, 1, 2), mark(2, 0, 3)],
    });
    expect(saved).toMatchObject({
      status: 200,
      body: {
        saved: true,
        status: "in_progress",
        accepted: [
          {
            position: 0,
            seq: 1,
            revision: 1,
            acceptedRevision: 1,
            currentSeq: 1,
          },
          {
            position: 1,
            seq: 2,
            revision: 1,
            acceptedRevision: 1,
            currentSeq: 2,
          },
          {
            position: 2,
            seq: 3,
            revision: 1,
            acceptedRevision: 1,
            currentSeq: 3,
          },
        ],
        conflicts: [],
      },
    });

    const done = await submitAttempt(client, id);
    expect(done.status).toBe(200);
    expect(body(done).status).toBe("submitted");
    expect(body(done).result).toMatchObject({
      score: 1.75,
      correct: 2,
      wrong: 1,
      blank: 1,
    });
    const questions = body(done).questions as { correct: number }[];
    expect(questions.map((q) => q.correct)).toEqual([0, 1, 2, 3]);
  });

  it("starting twice carries on with the same attempt", async () => {
    const first = await startAttempt(client, "mock-1");
    const second = await startAttempt(client, "mock-1");
    expect(body(second).id).toBe(body(first).id);
  });

  it("keeps the newest answer when an old save arrives late", async () => {
    const id = body(await startAttempt(client, "mock-1")).id as string;
    await saveAnswers(client, id, { answers: [mark(0, 3, 5)] });
    await saveAnswers(client, id, { answers: [mark(0, 1, 4)] });
    const view = await getAttempt(client, id);
    const first = (body(view).questions as { chosen: number }[])[0];
    expect(first.chosen).toBe(3);
  });

  it("refuses a save once it is handed in and says why", async () => {
    const id = body(await startAttempt(client, "mock-1")).id as string;
    await submitAttempt(client, id);
    const late = await saveAnswers(client, id, { answers: [mark(0, 0, 9)] });
    expect(late).toEqual({
      status: 200,
      body: {
        saved: false,
        status: "submitted",
        accepted: [],
        conflicts: [],
      },
    });
  });

  it("grades an attempt whose time ran out as expired", async () => {
    const id = body(await startAttempt(client, "mock-1")).id as string;
    await saveAnswers(client, id, { answers: [mark(0, 0, 1)] });
    await db.query(
      "update public.attempts set ends_at = now() - interval '10 minutes' where id = $1",
      [id],
    );
    const view = await getAttempt(client, id);
    expect(body(view).status).toBe("expired");
    expect(body(view).result).toMatchObject({ correct: 1, blank: 3 });
  });

  it("gives a stranger 401 and another student 404", async () => {
    const id = body(await startAttempt(client, "mock-1")).id as string;
    user = null;
    expect((await startAttempt(client, "mock-1")).status).toBe(401);
    expect((await getAttempt(client, id)).status).toBe(401);
    expect((await setAttemptPosition(client, id, { position: 1 })).status).toBe(
      401,
    );
    user = BOB;
    expect((await getAttempt(client, id)).status).toBe(404);
    expect((await submitAttempt(client, id)).status).toBe(404);
    expect(
      (await saveAnswers(client, id, { answers: [mark(0, 1, 1)] })).status,
    ).toBe(404);
    // Bob's attempt is his own, and Alice's is untouched.
    expect(body(await startAttempt(client, "mock-1")).id).not.toBe(id);
    user = ALICE;
    const view = await getAttempt(client, id);
    expect(body(view).status).toBe("in_progress");
  });

  it("answers 404 for an unknown or unpublished test and an unknown attempt", async () => {
    expect((await startAttempt(client, "nope")).status).toBe(404);
    await db.query("update public.tests set published = false");
    expect((await startAttempt(client, "mock-1")).status).toBe(404);
    expect((await getAttempt(client, GONE)).status).toBe(404);
  });

  it("answers 400 when a save names a question the test does not have", async () => {
    const id = body(await startAttempt(client, "mock-1")).id as string;
    const result = await saveAnswers(client, id, { answers: [mark(40, 1, 1)] });
    expect(result).toEqual({ status: 400, body: { error: "bad_input" } });
  });
});
