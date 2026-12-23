// @vitest-environment node
// list_published_tests (queue task t45) on a real Postgres: the real migrations
// in PGlite, then a student, a stranger and a signed-out caller. Supabase's auth
// schema and roles are stood in for by a few lines of SQL.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const ALICE = "00000000-0000-0000-0000-00000000000a";
const BOB = "00000000-0000-0000-0000-00000000000b";
const T1 = "10000000-0000-0000-0000-000000000001";
const T2 = "10000000-0000-0000-0000-000000000002";
const T3 = "10000000-0000-0000-0000-000000000003";
const T_HIDDEN = "10000000-0000-0000-0000-000000000009";
const folder = fileURLToPath(
  new URL("../../../supabase/migrations/", import.meta.url),
);
const files = readdirSync(folder)
  .filter((name) => name.endsWith(".sql"))
  .sort();

let db: PGlite;

type Item = {
  slug: string;
  title: string;
  durationMinutes: number;
  marksPerCorrect: number;
  marksLostPerWrong: number;
  questionCount: number;
  attempts: number;
  inProgress: boolean;
};
type Listing = { items: Item[] };

async function call<T>(
  role: "anon" | "authenticated",
  user: string | null,
  sql: string,
): Promise<T> {
  await db.query("select set_config('test.uid', $1, false)", [user ?? ""]);
  await db.exec(`set role ${role}`);
  try {
    const { rows } = await db.query<{ out: T }>(sql);
    return rows[0]?.out as T;
  } finally {
    await db.exec("reset role");
  }
}

const list = (user: string) =>
  call<Listing>(
    "authenticated",
    user,
    "select public.list_published_tests() as out",
  );

// Three published tests (2, 1 and 0 questions), one unpublished with a question
// and a key. Alice: mock-1 submitted + open (time left), mock-2 open but over
// time. Bob: mock-1 open.
async function seed() {
  await db.exec(`
    truncate public.tests cascade;
    insert into public.tests (id, slug, title, duration_minutes, marks_per_correct, marks_lost_per_wrong, published, created_at) values
      ('${T1}', 'mock-1', 'Mock 1', 90, 1, 0.25, true, '2026-12-01 10:00:00+00'),
      ('${T2}', 'mock-2', 'Mock 2', 60, 2, 0, true,  '2026-12-02 10:00:00+00'),
      ('${T3}', 'mock-3', 'Mock 3', 30, 1, 0, true,  '2026-12-03 10:00:00+00'),
      ('${T_HIDDEN}', 'secret-draft', 'Draft', 90, 1, 0, false, '2026-12-04 10:00:00+00');
    insert into public.test_questions (test_id, position, question_id, section, stem, options) values
      ('${T1}', 0, 'QA-1', 'verbal', 'SECRET STEM ONE', '["a","b","c","d"]'),
      ('${T1}', 1, 'QA-2', 'verbal', 'SECRET STEM TWO', '["a","b","c","d"]'),
      ('${T2}', 0, 'QA-3', 'logical', 'SECRET STEM THREE', '["a","b","c","d"]'),
      ('${T_HIDDEN}', 0, 'QA-4', 'verbal', 'DRAFT STEM', '["a","b","c","d"]');
    insert into public.answer_keys (test_id, position, correct, explanation) values
      ('${T1}', 0, 2, '"SECRET EXPLANATION"');
    insert into public.attempts
      (id, user_id, test_id, status, started_at, ends_at, submitted_at, marks_per_correct, marks_lost_per_wrong)
    values
      ('30000000-0000-0000-0000-000000000001', '${ALICE}', '${T1}', 'submitted',
        now() - interval '3 days', now() - interval '3 days' + interval '90 minutes', now() - interval '3 days', 1, 0.25);
    insert into public.attempts
      (id, user_id, test_id, status, started_at, ends_at, marks_per_correct, marks_lost_per_wrong)
    values
      ('30000000-0000-0000-0000-000000000002', '${ALICE}', '${T1}', 'in_progress',
        now(), now() + interval '90 minutes', 1, 0.25),
      ('30000000-0000-0000-0000-000000000003', '${ALICE}', '${T2}', 'in_progress',
        now() - interval '5 hours', now() - interval '4 hours', 2, 0),
      ('40000000-0000-0000-0000-000000000001', '${BOB}', '${T1}', 'in_progress',
        now(), now() + interval '90 minutes', 1, 0.25);
  `);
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
    -- Supabase grants new public tables and functions to these roles; do the
    -- same, so the revokes in the migrations are what is being tested.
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

beforeEach(seed);

describe("who may call it", () => {
  it("is refused to anon at the door", async () => {
    await expect(
      call("anon", null, "select public.list_published_tests() as out"),
    ).rejects.toThrow(/permission denied/i);
  });

  it("says not_signed_in when the signed-in role has no user", async () => {
    await expect(
      call(
        "authenticated",
        null,
        "select public.list_published_tests() as out",
      ),
    ).rejects.toThrow(/not_signed_in/);
  });

  it("can be run again", async () => {
    const name = files.find((f) => f.endsWith("_list_published_tests.sql"));
    expect(name).toBeDefined();
    await db.exec(readFileSync(join(folder, name!), "utf8"));
    await db.exec(readFileSync(join(folder, name!), "utf8"));
    expect((await list(ALICE)).items).toHaveLength(3);
  });
});

describe("what a student sees", () => {
  it("lists the published tests, oldest first, and never a draft", async () => {
    const { items } = await list(ALICE);
    expect(items.map((i) => i.slug)).toEqual(["mock-1", "mock-2", "mock-3"]);
  });

  it("gives the length, the marking and the question count", async () => {
    const { items } = await list(ALICE);
    expect(items[0]).toMatchObject({
      slug: "mock-1",
      title: "Mock 1",
      durationMinutes: 90,
      marksPerCorrect: 1,
      marksLostPerWrong: 0.25,
      questionCount: 2,
    });
    expect(items[1]).toMatchObject({ durationMinutes: 60, questionCount: 1 });
    expect(items[2]).toMatchObject({ questionCount: 0 });
  });

  it("counts only the caller's own attempts", async () => {
    const alice = (await list(ALICE)).items;
    expect(alice.map((i) => i.attempts)).toEqual([2, 1, 0]);
    const bob = (await list(BOB)).items;
    expect(bob.map((i) => i.attempts)).toEqual([1, 0, 0]);
  });

  it("marks an open attempt with time left, not one whose time is over", async () => {
    const alice = (await list(ALICE)).items;
    expect(alice.map((i) => i.inProgress)).toEqual([true, false, false]);
    const bob = (await list(BOB)).items;
    expect(bob.map((i) => i.inProgress)).toEqual([true, false, false]);
  });

  it("sees the same list shape with no attempts at all", async () => {
    await db.exec("truncate public.attempts cascade");
    const { items } = await list(ALICE);
    expect(items.map((i) => [i.attempts, i.inProgress])).toEqual([
      [0, false],
      [0, false],
      [0, false],
    ]);
  });

  it("returns an empty list when nothing is published", async () => {
    await db.exec("update public.tests set published = false");
    expect(await list(ALICE)).toEqual({ items: [] });
  });
});

describe("what never leaves", () => {
  it("carries no question, option, key or explanation", async () => {
    const text = JSON.stringify(await list(ALICE));
    for (const word of [
      "SECRET",
      "DRAFT",
      "explanation",
      "correct",
      "options",
      "stem",
      "secret-draft",
    ]) {
      expect(text).not.toContain(word);
    }
    expect(Object.keys((await list(ALICE)).items[0]!).sort()).toEqual([
      "attempts",
      "durationMinutes",
      "inProgress",
      "marksLostPerWrong",
      "marksPerCorrect",
      "questionCount",
      "slug",
      "title",
    ]);
  });

  it("leaves the tables closed to the student", async () => {
    await expect(
      call("authenticated", ALICE, "select count(*) as out from public.tests"),
    ).rejects.toThrow(/permission denied/i);
  });
});
