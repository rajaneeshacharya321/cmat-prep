// @vitest-environment node
// Section practice (T-050) on a real Postgres: the real migrations in PGlite.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const ALICE = "00000000-0000-0000-0000-00000000000a";
const OPEN = "10000000-0000-0000-0000-000000000001";
const MOCK = "10000000-0000-0000-0000-000000000002";
const folder = fileURLToPath(
  new URL("../../../supabase/migrations/", import.meta.url),
);

let db: PGlite;

async function alice<T>(sql: string): Promise<T> {
  await db.query("select set_config('test.uid', $1, false)", [ALICE]);
  await db.exec("set role authenticated");
  try {
    const { rows } = await db.query<{ out: T }>(sql);
    return rows[0]?.out as T;
  } finally {
    await db.exec("reset role");
  }
}

const questions = () =>
  alice<Record<string, unknown>[]>(
    "select public.get_practice_questions(null, 20) as out",
  );
const check = (test: string, position: number) =>
  alice<{ right: boolean; correct: number }>(
    `select public.check_practice_answer('${test}', ${position}, 1, null) as out`,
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
    alter default privileges in schema public grant all on tables to anon, authenticated;
    alter default privileges in schema public grant execute on functions to anon, authenticated;
    insert into auth.users values ('${ALICE}');
  `);
  for (const file of readdirSync(folder).sort()) {
    if (file.endsWith(".sql")) {
      await db.exec(readFileSync(join(folder, file), "utf8"));
    }
  }
  // q-shared is in both the practice test and the mock.
  await db.exec(`
    insert into public.tests (id, slug, title, duration_minutes, marks_per_correct, marks_lost_per_wrong, published, in_practice)
      values ('${OPEN}', 'drill', 'Drill', 90, 1, 0, true, true), ('${MOCK}', 'mock', 'Mock', 90, 1, 0, true, false);
    insert into public.test_questions (test_id, position, question_id, section, stem, options)
      values
        ('${OPEN}', 0, 'q-own', 'verbal', 'A?', '["1","2","3","4"]'),
        ('${OPEN}', 1, 'q-shared', 'logic', 'B?', '["1","2","3","4"]'),
        ('${MOCK}', 0, 'q-shared', 'logic', 'B?', '["1","2","3","4"]');
    insert into public.answer_keys (test_id, position, correct)
      values ('${OPEN}', 0, 1), ('${OPEN}', 1, 2), ('${MOCK}', 0, 2);
  `);
}, 60_000);

afterAll(() => db.close());

describe("section practice", () => {
  it("serves only practice tests, without keys or explanations", async () => {
    const list = await questions();
    expect(list).toHaveLength(2);
    for (const item of list) {
      expect(item.testId).toBe(OPEN);
      expect(Object.keys(item).sort()).toEqual([
        "kind",
        "options",
        "position",
        "section",
        "stem",
        "testId",
        "unit",
      ]);
    }
  });

  it("marks an answer, and never one from a mock-only test", async () => {
    await expect(check(OPEN, 0)).resolves.toMatchObject({
      right: true,
      correct: 1,
    });
    await expect(check(MOCK, 0)).rejects.toThrow("not_found");
  });

  it("gives no key for a question in an open attempt", async () => {
    await alice("select public.start_attempt('mock') as out");
    await expect(check(OPEN, 1)).rejects.toThrow("not_found");
    await expect(check(OPEN, 0)).resolves.toMatchObject({ right: true });
  });

  it("lists a wrong practice answer as a mistake until it is got right", async () => {
    const missed = async () =>
      (
        await alice<{ items: { questionId: string }[] }>(
          "select public.list_my_mistakes() as out",
        )
      ).items.map((item) => item.questionId);
    const answer = (chosen: number) =>
      alice(
        `select public.check_practice_answer('${OPEN}', 0, ${chosen}, null) as out`,
      );
    await answer(3);
    expect(await missed()).toContain("q-own");
    await answer(1);
    expect(await missed()).not.toContain("q-own");
    await answer(3);
    const data = await alice<{ practice: unknown[] }>(
      "select public.export_my_data() as out",
    );
    expect(data.practice).toHaveLength(1);
    await expect(
      alice("select public.delete_my_data() as out"),
    ).resolves.toMatchObject({ deleted: { practice: 1 } });
  });

  it("closes practice when a test is withdrawn", async () => {
    await db.exec(
      "update public.tests set published = false where slug = 'drill'",
    );
    await db.exec(
      "update public.tests set published = true where slug = 'drill'",
    );
    await expect(questions()).resolves.toEqual([]);
  });
});
