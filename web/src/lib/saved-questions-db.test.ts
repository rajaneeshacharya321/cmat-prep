// @vitest-environment node
// list_my_saved_questions (t242) on a real Postgres with the real migrations.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { parseSavedQuestions } from "./saved-questions-api";

const ALICE = "00000000-0000-0000-0000-00000000000a";
const BOB = "00000000-0000-0000-0000-00000000000b";
const ONE = "10000000-0000-0000-0000-000000000001";
const folder = fileURLToPath(
  new URL("../../../supabase/migrations/", import.meta.url),
);

let db: PGlite;

async function call<T>(
  role: "anon" | "authenticated",
  user: string | null,
  sql: string,
  params: unknown[] = [],
): Promise<T> {
  await db.query("select set_config('test.uid', $1, false)", [user ?? ""]);
  await db.exec(`set role ${role}`);
  try {
    const { rows } = await db.query<{ out: T }>(sql, params);
    return rows[0]?.out as T;
  } finally {
    await db.exec("reset role");
  }
}

const saved = async (user: string, ids: string[]) =>
  parseSavedQuestions(
    await call(
      "authenticated",
      user,
      "select public.list_my_saved_questions($1) as out",
      [ids],
    ),
  )?.map((q) => q.questionId);

const save = (user: string, id: string) =>
  call("authenticated", user, "select public.set_bookmark($1, true) as out", [
    id,
  ]);

async function start(user: string) {
  const view = await call<{ id: string }>(
    "authenticated",
    user,
    "select public.start_attempt('one') as out",
  );
  return view.id;
}

const submit = (user: string, id: string) =>
  call("authenticated", user, "select public.submit_attempt($1) as out", [id]);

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
  for (const file of readdirSync(folder)
    .filter((name) => name.endsWith(".sql"))
    .sort()) {
    await db.exec(readFileSync(join(folder, file), "utf8"));
  }
}, 60_000);

beforeEach(async () => {
  await db.exec(`
    truncate public.tests cascade;
    truncate public.bookmarks;
    insert into public.tests (id, slug, title, duration_minutes, marks_per_correct, marks_lost_per_wrong, published)
      values ('${ONE}', 'one', 'One', 90, 1, 0.25, true);
    insert into public.test_questions (test_id, position, question_id, section, stem, options, kind, unit)
      values ('${ONE}', 0, 'q-a', 'verbal', 'A?', '["1","2","3","4"]', 'choice', null),
             ('${ONE}', 1, 'q-b', 'logic', 'B?', '["1","2","3","4"]', 'choice', null);
    insert into public.answer_keys (test_id, position, correct, correct_number, tolerance, explanation)
      values ('${ONE}', 0, 0, null, 0, null), ('${ONE}', 1, 1, null, 0, null);
  `);
});
afterAll(() => db.close());

describe("list_my_saved_questions", () => {
  it("shows only saved questions from a finished test, to their owner", async () => {
    await save(ALICE, "q-a");
    expect(await saved(ALICE, ["q-a", "q-b"])).toEqual([]);
    await submit(ALICE, await start(ALICE));
    expect(await saved(ALICE, ["q-a", "q-b"])).toEqual(["q-a"]);
    expect(await saved(BOB, ["q-a"])).toEqual([]);
  });

  it("hides a question while it sits in an open attempt", async () => {
    await save(ALICE, "q-a");
    await submit(ALICE, await start(ALICE));
    await start(ALICE);
    expect(await saved(ALICE, ["q-a"])).toEqual([]);
  });

  it("refuses no ids, too many, and anyone signed out", async () => {
    await expect(saved(ALICE, [])).rejects.toThrow("bad_input");
    await expect(saved(ALICE, Array(101).fill("q"))).rejects.toThrow(
      "bad_input",
    );
    await expect(
      call(
        "anon",
        null,
        "select public.list_my_saved_questions(array['q-a']) as out",
      ),
    ).rejects.toThrow(/permission denied/);
  });
});
