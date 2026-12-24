// @vitest-environment node
// Runs the real migrations in PGlite (Postgres compiled to WASM) and then tries
// to use them the way a student, a stranger and a cheat would. Supabase's auth
// schema and roles are stood in for by a few lines of SQL.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const ALICE = "00000000-0000-0000-0000-00000000000a";
const BOB = "00000000-0000-0000-0000-00000000000b";
const TEST = "10000000-0000-0000-0000-000000000001";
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
  timingTracked: boolean;
  questions: (Record<string, unknown> & { secondsSpent?: number | null })[];
  result: null | {
    score: number;
    correct: number;
    wrong: number;
    blank: number;
    sections: Record<string, unknown>;
    marksPerCorrect: number;
    marksLostPerWrong: number;
  };
};

async function as<T>(
  user: string | null,
  sql: string,
  params: unknown[] = [],
): Promise<T> {
  await db.query("select set_config('test.uid', $1, false)", [user ?? ""]);
  await db.exec(`set role ${user ? "authenticated" : "anon"}`);
  try {
    const { rows } = await db.query<{ out: T }>(sql, params);
    return rows[0]?.out as T;
  } finally {
    await db.exec("reset role");
  }
}

const start = (user: string | null) =>
  as<View>(user, "select public.start_attempt('mock-1') as out");
const get = (user: string, id: string) =>
  as<View>(user, "select public.get_attempt($1) as out", [id]);
const submit = (user: string, id: string) =>
  as<View>(user, "select public.submit_attempt($1) as out", [id]);
const save = (user: string, id: string, answers: unknown) =>
  as<{ saved: boolean; status: string }>(
    user,
    "select public.save_answers($1, $2::jsonb) as out",
    [id, JSON.stringify(answers)],
  );
const endedAgo = (id: string, interval: string) =>
  db.query(
    "update public.attempts set ends_at = now() - $2::interval where id = $1",
    [id, interval],
  );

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
    -- Supabase grants new public tables to these roles; do the same, so the
    -- revokes in the migration are what is being tested.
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

describe("migrations on a real Postgres", () => {
  it("can all be run a second time", async () => {
    for (const name of files)
      await db.exec(readFileSync(join(folder, name), "utf8"));
  });
});

describe("what a browser cannot do", () => {
  it.each([
    "answer_keys",
    "tests",
    "test_questions",
    "attempts",
    "attempt_answers",
  ])("read %s directly", async (table) => {
    await expect(
      as(ALICE, `select count(*) as out from public.${table}`),
    ).rejects.toThrow(/permission denied/);
  });
  it("give itself a score", async () => {
    await start(ALICE);
    await expect(
      as(ALICE, "update public.attempts set score = 100"),
    ).rejects.toThrow(/permission denied/);
  });
  it("call the internal view or grader", async () => {
    const { id } = await start(ALICE);
    for (const fn of ["attempt_view", "attempt_finish"]) {
      await expect(
        as(ALICE, `select public.${fn}($1) as out`, [id]),
      ).rejects.toThrow(/permission denied/);
    }
  });
  it("start an attempt without signing in", async () => {
    await expect(start(null)).rejects.toThrow(/permission denied/);
  });
  it("touch someone else's attempt", async () => {
    const { id } = await start(ALICE);
    await expect(get(BOB, id)).rejects.toThrow(/not_found/);
    await expect(submit(BOB, id)).rejects.toThrow(/not_found/);
    await expect(
      save(BOB, id, [{ position: 0, chosen: 0, seq: 1 }]),
    ).rejects.toThrow(/not_found/);
  });
  it("start a test that is not published", async () => {
    await db.exec("update public.tests set published = false");
    await expect(start(ALICE)).rejects.toThrow(/not_found/);
  });
  it("see a key or an explanation while the attempt is open", async () => {
    const view = await start(ALICE);
    expect(JSON.stringify(view)).not.toMatch(/secret|"correct"|explanation/);
    expect(view.result).toBeNull();
  });
  it("save an impossible option or an unknown question", async () => {
    const { id } = await start(ALICE);
    await expect(
      save(ALICE, id, [{ position: 0, chosen: 7, seq: 1 }]),
    ).rejects.toThrow();
    await expect(
      save(ALICE, id, [{ position: 99, chosen: 0, seq: 1 }]),
    ).rejects.toThrow(/bad_input/);
  });
});

describe("taking a test", () => {
  it("resumes the open attempt instead of making another", async () => {
    const first = await start(ALICE);
    expect(first.timingTracked).toBe(true);
    await save(ALICE, first.id, [{ position: 1, chosen: 2, seq: 1 }]);
    const again = await start(ALICE);
    expect(again.id).toBe(first.id);
    expect(again.questions[1]?.chosen).toBe(2);
  });
  it("ignores a stale save that arrives late", async () => {
    const { id } = await start(ALICE);
    await save(ALICE, id, [{ position: 0, chosen: 3, seq: 5 }]);
    await save(ALICE, id, [{ position: 0, chosen: 1, seq: 4 }]);
    expect((await get(ALICE, id)).questions[0]?.chosen).toBe(3);
  });
  it("stores cumulative question seconds without double counting or changing the score", async () => {
    const { id } = await start(ALICE);
    await save(ALICE, id, [
      { position: 0, chosen: null, flagged: false, seq: 1, secondsSpent: 30 },
    ]);
    expect((await get(ALICE, id)).questions[0]?.secondsSpent).toBe(30);

    // A newer cumulative value cannot lower the saved time; an old sequence
    // cannot overwrite either the answer or the timer.
    await save(ALICE, id, [
      { position: 0, chosen: null, flagged: false, seq: 2, secondsSpent: 12 },
    ]);
    await save(ALICE, id, [
      { position: 0, chosen: 3, flagged: false, seq: 1, secondsSpent: 90 },
    ]);
    expect((await get(ALICE, id)).questions[0]).toMatchObject({
      chosen: null,
      secondsSpent: 30,
    });

    await expect(
      save(ALICE, id, [
        {
          position: 0,
          chosen: 1,
          flagged: false,
          seq: 3,
          secondsSpent: 21_601,
        },
      ]),
    ).rejects.toThrow(/bad_input/);
    const done = await submit(ALICE, id);
    expect(done.result?.score).toBe(0);
    expect(done.questions[0]?.secondsSpent).toBe(30);
  });
  it("does not pretend historical attempts have timing data", async () => {
    const { id } = await start(ALICE);
    await db.query(
      "update public.attempts set timing_enabled = false where id = $1",
      [id],
    );
    const old = await get(ALICE, id);
    expect(old.timingTracked).toBe(false);
    expect(old.questions[0]?.secondsSpent).toBeNull();
  });
  it("lets an answer be cleared", async () => {
    const { id } = await start(ALICE);
    await save(ALICE, id, [{ position: 0, chosen: 3, seq: 1 }]);
    await save(ALICE, id, [{ position: 0, chosen: null, seq: 2 }]);
    expect((await get(ALICE, id)).questions[0]?.chosen).toBeNull();
  });
  it("grades right, wrong and blank with negative marking, by section", async () => {
    const { id } = await start(ALICE);
    await save(ALICE, id, [
      { position: 0, chosen: 0, seq: 1 },
      { position: 1, chosen: 1, seq: 1 },
      { position: 2, chosen: 0, seq: 1 },
    ]);
    const done = await submit(ALICE, id);
    expect(done.status).toBe("submitted");
    expect(done.result).toMatchObject({
      score: 1.75,
      correct: 2,
      wrong: 1,
      blank: 1,
      sections: {
        verbal: { total: 2, correct: 2, wrong: 0, blank: 0 },
        logical: { total: 2, correct: 0, wrong: 1, blank: 1 },
      },
      marksPerCorrect: 1,
      marksLostPerWrong: 0.25,
    });
    expect(done.questions[2]).toMatchObject({
      correct: 2,
      explanation: { why: "secret" },
    });
  });
  it("is safe to submit twice, and closed to saves afterwards", async () => {
    const { id } = await start(ALICE);
    const one = await submit(ALICE, id);
    expect(await save(ALICE, id, [{ position: 0, chosen: 0, seq: 9 }])).toEqual(
      {
        saved: false,
        status: "submitted",
      },
    );
    expect((await submit(ALICE, id)).result).toEqual(one.result);
  });
  it("does not rescore when the test's marking is edited mid-attempt", async () => {
    const { id } = await start(ALICE);
    await save(ALICE, id, [{ position: 0, chosen: 0, seq: 1 }]);
    await db.exec("update public.tests set marks_per_correct = 50");
    expect((await submit(ALICE, id)).result?.score).toBe(1);
  });
});

describe("the clock", () => {
  it("accepts a save inside the five second grace", async () => {
    const { id } = await start(ALICE);
    await endedAgo(id, "2 seconds");
    expect(
      (await save(ALICE, id, [{ position: 0, chosen: 0, seq: 1 }])).saved,
    ).toBe(true);
  });
  it("refuses a save after it, and grades what was there", async () => {
    const { id } = await start(ALICE);
    await save(ALICE, id, [{ position: 0, chosen: 0, seq: 1 }]);
    await endedAgo(id, "1 minute");
    expect(await save(ALICE, id, [{ position: 1, chosen: 1, seq: 1 }])).toEqual(
      {
        saved: false,
        status: "expired",
      },
    );
    expect((await get(ALICE, id)).result?.correct).toBe(1);
  });
  it("closes an abandoned attempt the next time it is opened", async () => {
    const { id } = await start(ALICE);
    await endedAgo(id, "1 hour");
    expect((await get(ALICE, id)).status).toBe("expired");
  });
  it("gives a new attempt once the old one has run out", async () => {
    const old = await start(ALICE);
    await endedAgo(old.id, "1 hour");
    const fresh = await start(ALICE);
    expect(fresh.id).not.toBe(old.id);
    expect(fresh.status).toBe("in_progress");
  });
});
