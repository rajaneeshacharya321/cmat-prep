// @vitest-environment node
// Runs the real migrations in PGlite and checks expire_overdue_attempts (queue
// task t41): attempts whose time ran out and whose owner never came back are
// closed and graded by the server, once, and nobody else can run the function.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const ALICE = "00000000-0000-0000-0000-00000000000a";
const BOB = "00000000-0000-0000-0000-00000000000b";
const TEST = "10000000-0000-0000-0000-000000000001";
const CLIENT = "30000000-0000-4000-8000-00000000000e";
let opCounter = 1;
const nextOp = () =>
  `50000000-0000-4000-8000-${String(opCounter++).padStart(12, "0")}`;
const folder = fileURLToPath(
  new URL("../../../supabase/migrations/", import.meta.url),
);
const files = readdirSync(folder)
  .filter((name) => name.endsWith(".sql"))
  .sort();

let db: PGlite;

type View = {
  id: string;
  status: string;
  questions: Record<string, unknown>[];
  result: null | {
    score: number;
    correct: number;
    wrong: number;
    blank: number;
    submittedAt: string;
  };
};
type Row = {
  status: string;
  score: string | null;
  correct_count: number | null;
  wrong_count: number | null;
  blank_count: number | null;
  submitted_at: string | null;
  ends_at: string;
};

async function as<T>(
  role: "anon" | "authenticated" | "service_role",
  uid: string | null,
  sql: string,
  params: unknown[] = [],
): Promise<T> {
  await db.query("select set_config('test.uid', $1, false)", [uid ?? ""]);
  await db.exec(`set role ${role}`);
  try {
    const { rows } = await db.query<{ out: T }>(sql, params);
    return rows[0]?.out as T;
  } finally {
    await db.exec("reset role");
  }
}

const student = <T>(uid: string, sql: string, params: unknown[] = []) =>
  as<T>("authenticated", uid, sql, params);
const start = (uid: string) =>
  student<View>(uid, "select public.start_attempt('mock-1') as out");
const get = (uid: string, id: string) =>
  student<View>(uid, "select public.get_attempt($1) as out", [id]);
const save = (uid: string, id: string, answers: unknown) =>
  student<{ saved: boolean; status: string }>(
    uid,
    "select public.save_answers($1, $2::jsonb) as out",
    [
      id,
      JSON.stringify(
        Array.isArray(answers)
          ? answers.map((raw) => ({
              ...(raw as Record<string, unknown>),
              flagged: (raw as Record<string, unknown>).flagged ?? false,
              baseRevision: 0,
              clientId: CLIENT,
              operationId: nextOp(),
            }))
          : answers,
      ),
    ],
  );
const submit = (uid: string, id: string) =>
  student<View>(uid, "select public.submit_attempt($1) as out", [id]);
// the sweep, as the server runs it
const sweep = (limit?: number, grace?: string) =>
  as<number>(
    "service_role",
    null,
    limit === undefined
      ? "select public.expire_overdue_attempts() as out"
      : "select public.expire_overdue_attempts($1, $2::interval) as out",
    limit === undefined ? [] : [limit, grace ?? "5 seconds"],
  );
const endedAgo = (id: string, interval: string) =>
  db.query(
    "update public.attempts set ends_at = now() - $2::interval where id = $1",
    [id, interval],
  );
const row = async (id: string) =>
  (
    await db.query<Row>(
      `select status, score::text as score, correct_count, wrong_count, blank_count,
         submitted_at::text as submitted_at, ends_at::text as ends_at
       from public.attempts where id = $1`,
      [id],
    )
  ).rows[0] as Row;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role;
    create schema auth;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable
      as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    grant usage on schema auth, public to anon, authenticated, service_role;
    grant execute on function auth.uid() to anon, authenticated, service_role;
    -- Supabase grants new public tables and functions to these roles; do the
    -- same, so what the migration revokes is what is being tested.
    alter default privileges in schema public grant all on tables to anon, authenticated;
    alter default privileges in schema public grant execute on functions to anon, authenticated;
    insert into auth.users values ('${ALICE}'), ('${BOB}');
  `);
  for (const name of files)
    await db.exec(readFileSync(join(folder, name), "utf8"));
}, 60_000);

afterAll(async () => {
  await db?.close();
});

beforeEach(async () => {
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

describe("who may run the sweep", () => {
  it("is not for a student or a stranger", async () => {
    await expect(
      student(ALICE, "select public.expire_overdue_attempts() as out"),
    ).rejects.toThrow(/permission denied/);
    await expect(
      as("anon", null, "select public.expire_overdue_attempts() as out"),
    ).rejects.toThrow(/permission denied/);
  });
  it("is for the service role", async () => {
    expect(await sweep()).toBe(0);
  });
  it("can be run a second time as a migration", async () => {
    await db.exec(
      readFileSync(
        join(folder, "20261220000200_expire_overdue_attempts.sql"),
        "utf8",
      ),
    );
    expect(await sweep()).toBe(0);
  });
});

describe("closing attempts nobody came back to", () => {
  it("grades an overdue attempt as expired, at the deadline", async () => {
    const { id } = await start(ALICE);
    // position 0 right, position 1 wrong, two blank: 1 - 0.25 marks
    await save(ALICE, id, [
      { position: 0, chosen: 0, seq: 1 },
      { position: 1, chosen: 0, seq: 1 },
    ]);
    await endedAgo(id, "10 minutes");

    expect(await sweep()).toBe(1);

    const closed = await row(id);
    expect(closed.status).toBe("expired");
    expect(Number(closed.score)).toBe(0.75);
    expect(closed.correct_count).toBe(1);
    expect(closed.wrong_count).toBe(1);
    expect(closed.blank_count).toBe(2);
    // stamped with the deadline, not with the time the sweep ran
    expect(closed.submitted_at).toBe(closed.ends_at);
  });

  it("leaves a running attempt and one still inside the grace time alone", async () => {
    const running = await start(ALICE);
    const justOver = await start(BOB);
    await endedAgo(justOver.id, "2 seconds");

    expect(await sweep()).toBe(0);
    expect((await row(running.id)).status).toBe("in_progress");
    expect((await row(justOver.id)).status).toBe("in_progress");

    // the same attempt is closed once the grace time has passed
    await endedAgo(justOver.id, "6 seconds");
    expect(await sweep()).toBe(1);
    expect((await row(justOver.id)).status).toBe("expired");
  });

  it("leaves an attempt that was already submitted as it was", async () => {
    const { id } = await start(ALICE);
    await save(ALICE, id, [{ position: 2, chosen: 2, seq: 1 }]);
    await submit(ALICE, id);
    const before = await row(id);
    await endedAgo(id, "1 hour");

    expect(await sweep()).toBe(0);
    const after = await row(id);
    expect(after.status).toBe("submitted");
    expect(after.score).toBe(before.score);
    expect(after.submitted_at).toBe(before.submitted_at);
  });

  it("grades once: a second run changes nothing", async () => {
    const { id } = await start(ALICE);
    await save(ALICE, id, [{ position: 3, chosen: 3, seq: 1 }]);
    await endedAgo(id, "1 hour");
    expect(await sweep()).toBe(1);
    const first = await row(id);

    expect(await sweep()).toBe(0);
    expect(await row(id)).toEqual(first);
  });

  it("stops at the limit and finishes on the next call", async () => {
    const a = await start(ALICE);
    const b = await start(BOB);
    await endedAgo(a.id, "2 hours");
    await endedAgo(b.id, "1 hour");

    expect(await sweep(1)).toBe(1);
    // the one that ended first goes first
    expect((await row(a.id)).status).toBe("expired");
    expect((await row(b.id)).status).toBe("in_progress");
    expect(await sweep(1)).toBe(1);
    expect((await row(b.id)).status).toBe("expired");
    expect(await sweep(1)).toBe(0);
  });

  it("refuses limits and grace times that make no sense", async () => {
    await expect(sweep(0)).rejects.toThrow(/bad_input/);
    await expect(sweep(5001)).rejects.toThrow(/bad_input/);
    await expect(sweep(10, "-1 second")).rejects.toThrow(/bad_input/);
    await expect(sweep(10, "2 hours")).rejects.toThrow(/bad_input/);
  });
});

describe("what the student sees afterwards", () => {
  it("gets the result and the keys, and cannot save any more", async () => {
    const { id } = await start(ALICE);
    await save(ALICE, id, [{ position: 0, chosen: 0, seq: 1 }]);
    await endedAgo(id, "10 minutes");
    await sweep();

    const view = await get(ALICE, id);
    expect(view.status).toBe("expired");
    expect(view.result?.correct).toBe(1);
    expect(view.questions[0]).toMatchObject({ correct: 0 });
    expect(await save(ALICE, id, [{ position: 1, chosen: 1, seq: 2 }])).toEqual(
      { saved: false, status: "expired", accepted: [], conflicts: [] },
    );
    // the late save changed nothing
    expect((await get(ALICE, id)).result?.correct).toBe(1);
  });

  it("can start a fresh attempt on the same test", async () => {
    const old = await start(ALICE);
    await endedAgo(old.id, "10 minutes");
    await sweep();

    const next = await start(ALICE);
    expect(next.id).not.toBe(old.id);
    expect(next.status).toBe("in_progress");
  });

  it("gives the same grade as the student coming back by themselves", async () => {
    const swept = await start(ALICE);
    const byHand = await start(BOB);
    const answers = [
      { position: 0, chosen: 0, seq: 1 },
      { position: 2, chosen: 1, seq: 1 },
    ];
    await save(ALICE, swept.id, answers);
    await save(BOB, byHand.id, answers);
    await endedAgo(swept.id, "10 minutes");
    await endedAgo(byHand.id, "10 minutes");

    // Bob comes back and reads his attempt: graded the old, lazy way
    await get(BOB, byHand.id);
    // Alice never does: only the sweep is left to close hers
    expect(await sweep()).toBe(1);
    const a = await row(swept.id);
    const b = await row(byHand.id);
    expect([a.status, a.score, a.correct_count, a.wrong_count]).toEqual([
      b.status,
      b.score,
      b.correct_count,
      b.wrong_count,
    ]);
  });
});
