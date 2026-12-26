// @vitest-environment node
// Runs the real migrations and the SQL that content:seed writes in PGlite, then
// takes the seeded test the way a student would. Same stand-ins as attempts-db.test.ts.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { goodChoice, goodNumeric, goodPassageSet } from "./question-fixtures";
import { planSeed, seedSql } from "./test-seed";

const ALICE = "00000000-0000-0000-0000-00000000000a";
const CLIENT = "30000000-0000-4000-8000-00000000000f";
const folder = fileURLToPath(
  new URL("../../../supabase/migrations/", import.meta.url),
);

let db: PGlite;

const file = (path: string, data: unknown) => ({
  path,
  text: JSON.stringify(data),
});

function seedFor(overrides: Record<string, unknown> = {}, devPublish = true) {
  const plan = planSeed(
    [
      file("tests/mock-1.json", {
        slug: "mock-1",
        title: "Mock 1",
        duration_minutes: 90,
        marks_per_correct: 1,
        marks_lost_per_wrong: 0.25,
        published: true,
        questions: ["QA-9001", "QS-9001"],
        ...overrides,
      }),
    ],
    [
      file("bank/a.json", goodChoice()),
      file("bank/set.json", goodPassageSet()),
      file("bank/n.json", goodNumeric()),
    ],
    { today: "2026-12-16", devPublish },
  );
  if (!plan.ok) throw new Error(JSON.stringify(plan.problems));
  return plan.tests.map(seedSql).join("\n");
}

async function asAlice<T>(sql: string, params: unknown[] = []): Promise<T> {
  await db.query("select set_config('test.uid', $1, false)", [ALICE]);
  await db.exec("set role authenticated");
  try {
    const { rows } = await db.query<{ out: T }>(sql, params);
    return rows[0]?.out as T;
  } finally {
    await db.exec("reset role");
  }
}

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
    insert into auth.users values ('${ALICE}');
  `);
  for (const name of readdirSync(folder)
    .filter((n) => n.endsWith(".sql"))
    .sort())
    await db.exec(readFileSync(join(folder, name), "utf8"));
}, 60_000);

afterAll(async () => {
  await db?.close();
});

type View = {
  id: string;
  questions: { position: number; stem: string; correct?: number }[];
  result: null | { score: number; correct: number; wrong: number };
};

describe("content:seed SQL in a real database", () => {
  it("seeds a test that a student can take and that grades by the seeded keys", async () => {
    await db.exec(seedFor());

    const started = await asAlice<View>(
      "select public.start_attempt('mock-1') as out",
    );
    expect(started.questions).toHaveLength(3);
    expect(started.questions.every((q) => q.correct === undefined)).toBe(true);
    expect(started.questions[1].stem).toContain(
      "Hill towns depend on one road.",
    );

    // the keys are in the database, in the same order as the plan
    const { rows } = await db.query<{ correct: number }>(
      "select correct from public.answer_keys order by position",
    );
    const keys = rows.map((r) => r.correct);

    await asAlice("select public.save_answers($1, $2::jsonb) as out", [
      started.id,
      JSON.stringify([
        {
          position: 0,
          chosen: keys[0],
          seq: 1,
          flagged: false,
          baseRevision: 0,
          clientId: CLIENT,
          operationId: "60000000-0000-4000-8000-000000000001",
        },
        {
          position: 1,
          chosen: keys[1],
          seq: 1,
          flagged: false,
          baseRevision: 0,
          clientId: CLIENT,
          operationId: "60000000-0000-4000-8000-000000000002",
        },
        {
          position: 2,
          chosen: (keys[2] + 1) % 4,
          seq: 1,
          flagged: false,
          baseRevision: 0,
          clientId: CLIENT,
          operationId: "60000000-0000-4000-8000-000000000003",
        },
      ]),
    ]);
    const done = await asAlice<View>(
      "select public.submit_attempt($1) as out",
      [started.id],
    );
    expect(done.result).toMatchObject({ correct: 2, wrong: 1 });
    expect(done.result?.score).toBeCloseTo(1.75);
  });

  it("seeds a numeric question that grades inside its tolerance and hides the key", async () => {
    await db.exec(
      seedFor({ slug: "mock-num", questions: ["QA-9001", "QA-9002"] }),
    );

    const started = await asAlice<{
      id: string;
      questions: Record<string, unknown>[];
    }>("select public.start_attempt('mock-num') as out");
    expect(started.questions).toHaveLength(2);
    expect(started.questions[1]).toMatchObject({
      kind: "numeric",
      unit: "hours",
    });
    expect(JSON.stringify(started)).not.toContain("correctNumber");

    const key = await db.query<{ correct_number: string; tolerance: string }>(
      "select k.correct_number, k.tolerance from public.answer_keys k join public.tests t on t.id = k.test_id where t.slug = 'mock-num' and k.position = 1",
    );
    expect(Number(key.rows[0].correct_number)).toBe(2);
    expect(Number(key.rows[0].tolerance)).toBe(0.01);

    const keyed = await db.query<{ correct: number }>(
      "select k.correct from public.answer_keys k join public.tests t on t.id = k.test_id where t.slug = 'mock-num' and k.position = 0",
    );
    await asAlice("select public.save_answers($1, $2::jsonb) as out", [
      started.id,
      JSON.stringify([
        {
          position: 0,
          chosen: keyed.rows[0].correct,
          seq: 1,
          flagged: false,
          baseRevision: 0,
          clientId: CLIENT,
          operationId: "60000000-0000-4000-8000-000000000004",
        },
        {
          position: 1,
          number: 2.01,
          seq: 1,
          flagged: false,
          baseRevision: 0,
          clientId: CLIENT,
          operationId: "60000000-0000-4000-8000-000000000005",
        },
      ]),
    ]);
    const done = await asAlice<View>(
      "select public.submit_attempt($1) as out",
      [started.id],
    );
    expect(done.result).toMatchObject({ correct: 2, wrong: 0 });
  });
  it("can run again without doubling anything", async () => {
    await db.exec(seedFor({ slug: "mock-3" }));
    await db.exec(seedFor({ slug: "mock-3" }));
    const tests = await db.query<{ n: number }>(
      "select count(*)::int as n from public.tests where slug = 'mock-3'",
    );
    expect(tests.rows[0].n).toBe(1);
    const questions = await db.query<{ n: number }>(
      "select count(*)::int as n from public.test_questions q join public.tests t on t.id = q.test_id where t.slug = 'mock-3'",
    );
    expect(questions.rows[0].n).toBe(3);
  });

  it("refuses to reseed a test a student has already started, and changes nothing", async () => {
    // mock-1 was taken in the first test
    const before = await db.query<{ n: number }>(
      "select count(*)::int as n from public.attempts",
    );
    await expect(db.exec(seedFor())).rejects.toThrow(/test_has_attempts/);
    await db.exec("rollback");
    const after = await db.query<{ n: number }>(
      "select count(*)::int as n from public.attempts",
    );
    expect(after.rows[0].n).toBe(before.rows[0].n);
  });

  it("leaves an unpublished test closed to students", async () => {
    await db.exec(seedFor({ slug: "mock-2", published: false }, false));
    await expect(
      asAlice("select public.start_attempt('mock-2') as out"),
    ).rejects.toThrow(/not_found/);
  });
});

// T-215: a test holding an expired question cannot be started.
describe("expired questions", () => {
  const dated = (valid_until: string, slug: string) => {
    const plan = planSeed(
      [
        file(`tests/${slug}.json`, {
          slug,
          title: slug,
          duration_minutes: 10,
          marks_per_correct: 1,
          published: true,
          questions: ["QA-9001"],
        }),
      ],
      [file("bank/a.json", { ...goodChoice(), valid_until })],
      { today: "2000-01-01", devPublish: true },
    );
    if (!plan.ok) throw new Error(JSON.stringify(plan.problems));
    return plan.tests.map(seedSql).join("\n");
  };
  const start = (slug: string) =>
    asAlice("select public.start_attempt($1) as out", [slug]);

  it("starts a test before the date and refuses it after", async () => {
    await db.exec(dated("2999-12-31", "fresh"));
    await db.exec(dated("2001-01-01", "stale"));
    await expect(start("fresh")).resolves.toBeTruthy();
    await expect(start("stale")).rejects.toThrow("test_expired");
  });

  it("lets an open attempt carry on after its test expires", async () => {
    await db.exec(dated("2999-12-31", "turning"));
    await start("turning");
    await db.exec(
      `update public.test_questions set valid_until = '2001-01-01'
       where test_id = (select id from public.tests where slug = 'turning')`,
    );
    await expect(start("turning")).resolves.toBeTruthy();
  });
});
