// @vitest-environment node
// list_my_mistakes (t226) on a real Postgres: the real migrations in PGlite,
// real attempts through start, save and submit, then what the list holds.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { parseMistakes, type MistakesPage } from "./mistakes-api";

const ALICE = "00000000-0000-0000-0000-00000000000a";
const BOB = "00000000-0000-0000-0000-00000000000b";
const ONE = "10000000-0000-0000-0000-000000000001";
const TWO = "10000000-0000-0000-0000-000000000002";
const CLIENT = "30000000-0000-4000-8000-00000000000c";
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

async function list(user: string, limit = 20, offset = 0) {
  const raw = await call<MistakesPage>(
    "authenticated",
    user,
    "select public.list_my_mistakes($1, $2) as out",
    [limit, offset],
  );
  const page = parseMistakes(raw);
  expect(page).not.toBeNull();
  return page as MistakesPage;
}

const ids = (page: MistakesPage) => page.items.map((i) => i.questionId).sort();

async function start(user: string, slug: string) {
  const view = await call<{ id: string }>(
    "authenticated",
    user,
    "select public.start_attempt($1) as out",
    [slug],
  );
  return view.id;
}

async function take(
  user: string,
  slug: string,
  answers: { position: number; chosen?: number; number?: number }[],
) {
  const id = await start(user, slug);
  await call(
    "authenticated",
    user,
    "select public.save_answers($1, $2::jsonb) as out",
    [
      id,
      JSON.stringify(
        answers.map((a) => ({
          ...a,
          seq: 1,
          flagged: false,
          baseRevision: 0,
          clientId: CLIENT,
          operationId: nextOp(),
        })),
      ),
    ],
  );
  await call("authenticated", user, "select public.submit_attempt($1) as out", [
    id,
  ]);
  return id;
}

// Test one: q-a (answer A), q-b (answer B), q-n (numeric 7.2 within 0.01).
// Test two shares q-a.
async function seed() {
  await db.exec(`
    truncate public.tests cascade;
    insert into public.tests (id, slug, title, duration_minutes, marks_per_correct, marks_lost_per_wrong, published)
      values ('${ONE}', 'one', 'One', 90, 1, 0.25, true), ('${TWO}', 'two', 'Two', 90, 1, 0.25, true);
    insert into public.test_questions (test_id, position, question_id, section, stem, options, kind, unit)
      values
        ('${ONE}', 0, 'q-a', 'verbal', 'A?', '["1","2","3","4"]', 'choice', null),
        ('${ONE}', 1, 'q-b', 'logic', 'B?', '["1","2","3","4"]', 'choice', null),
        ('${ONE}', 2, 'q-n', 'maths', 'N?', '[]', 'numeric', 'km'),
        ('${TWO}', 0, 'q-a', 'verbal', 'A?', '["1","2","3","4"]', 'choice', null);
    insert into public.answer_keys (test_id, position, correct, correct_number, tolerance, explanation)
      values
        ('${ONE}', 0, 0, null, 0, '{"answer_line":"A","method":["one"]}'),
        ('${ONE}', 1, 1, null, 0, null),
        ('${ONE}', 2, null, 7.2, 0.01, null),
        ('${TWO}', 0, 0, null, 0, null);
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
    alter default privileges in schema public grant all on tables to anon, authenticated;
    alter default privileges in schema public grant execute on functions to anon, authenticated;
    insert into auth.users values ('${ALICE}'), ('${BOB}');
  `);
  for (const file of files) {
    await db.exec(readFileSync(join(folder, file), "utf8"));
  }
}, 60_000);

beforeEach(seed);
afterAll(() => db.close());

describe("list_my_mistakes", () => {
  it("holds wrong and blank answers, with the answer, and not right ones", async () => {
    await take(ALICE, "one", [
      { position: 0, chosen: 2 },
      { position: 2, number: 7.205 },
    ]);
    const page = await list(ALICE);
    expect(page.total).toBe(2);
    expect(ids(page)).toEqual(["q-a", "q-b"]);
    const a = page.items.find((i) => i.questionId === "q-a");
    expect(a).toMatchObject({ outcome: "wrong", chosen: 2, correct: 0 });
    expect(a?.explanation).toEqual({ answer_line: "A", method: ["one"] });
    expect(page.items.find((i) => i.questionId === "q-b")?.outcome).toBe(
      "blank",
    );
  });

  it("marks a numeric answer outside the tolerance wrong", async () => {
    await take(ALICE, "one", [{ position: 2, number: 7.3 }]);
    const n = (await list(ALICE)).items.find((i) => i.questionId === "q-n");
    expect(n).toMatchObject({
      outcome: "wrong",
      number: 7.3,
      correctNumber: 7.2,
      unit: "km",
    });
  });

  it("goes by the latest attempt: right later means gone", async () => {
    await take(ALICE, "one", [{ position: 0, chosen: 2 }]);
    await take(ALICE, "two", [{ position: 0, chosen: 0 }]);
    expect(ids(await list(ALICE))).toEqual(["q-b", "q-n"]);
  });

  it("hides a question while it sits in an open attempt", async () => {
    await take(ALICE, "one", [{ position: 0, chosen: 2 }]);
    await start(ALICE, "two");
    expect(ids(await list(ALICE))).toEqual(["q-b", "q-n"]);
  });

  it("grades an attempt that ran out of time before listing", async () => {
    const id = await start(ALICE, "one");
    expect((await list(ALICE)).total).toBe(0);
    await db.query(
      "update public.attempts set ends_at = now() - interval '1 minute' where id = $1",
      [id],
    );
    expect((await list(ALICE)).total).toBe(3);
  });

  it("is each student's own, and pages with a full total", async () => {
    await take(ALICE, "one", []);
    expect((await list(BOB)).total).toBe(0);
    const first = await list(ALICE, 2, 0);
    const rest = await list(ALICE, 2, 2);
    expect([first.total, rest.total]).toEqual([3, 3]);
    expect([...ids(first), ...ids(rest)].sort()).toEqual(["q-a", "q-b", "q-n"]);
    expect(await list(ALICE, 2, 10)).toEqual({ items: [], total: 3 });
  });

  it("refuses bad numbers, and anyone signed out", async () => {
    for (const [limit, offset] of [
      [0, 0],
      [51, 0],
      [1, -1],
      [1, 5001],
    ]) {
      await expect(list(ALICE, limit, offset)).rejects.toThrow("bad_input");
    }
    await expect(
      call("anon", null, "select public.list_my_mistakes() as out"),
    ).rejects.toThrow(/permission denied/);
    await expect(
      call("authenticated", null, "select public.list_my_mistakes() as out"),
    ).rejects.toThrow("not_signed_in");
  });
});
