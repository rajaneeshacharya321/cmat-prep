// @vitest-environment node
// The live project already runs some of the migrations (docs/T-556.md), so it
// may hold real rows made with the old functions. partial-migrations-db.test.ts
// shows the pasted bundle completes that mix on an empty database; this one
// shows that rows survive it and an open attempt can still be finished.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const root = fileURLToPath(
  new URL("../../../supabase/migrations/", import.meta.url),
);
const read = (name: string) => readFileSync(join(root, name), "utf8");
const bundle = readdirSync(root)
  .filter((name) => name.endsWith(".sql"))
  .sort()
  .map(read)
  .join("\n");
const LIVE = [
  "20261215000000_sheets.sql",
  "20261215000100_profiles.sql",
  "20261216000000_attempts.sql",
  "20261220000000_close_browser_privileges.sql",
  "20261220000200_expire_overdue_attempts.sql",
  "20261220000300_list_my_attempts.sql",
  "20261220000400_default_privileges.sql",
];

const STUDENT = "00000000-0000-4000-8000-000000000001";
const CLIENT = "00000000-0000-4000-8000-0000000000c1";
const OPERATION = "00000000-0000-4000-8000-0000000000f1";

type View = {
  id: string;
  status: string;
  questions: { position: number; chosen: number | null; seq: number }[];
  result: { score: number; correct: number; blank: number } | null;
};

let db: PGlite;
let attempt: string;

async function call<T>(sql: string, params: unknown[] = []): Promise<T> {
  const { rows } = await db.query<{ out: T }>(sql, params);
  return rows[0]!.out;
}

const count = (table: string) =>
  call<number>(`select count(*)::int as out from public.${table}`);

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
  `);
  for (const name of LIVE) await db.exec(read(name));

  // Made-up rows, written the way the old schema takes them.
  await db.exec(`
    insert into auth.users values ('${STUDENT}');
    insert into public.sheets (user_id, at_ms, score, total)
      values ('${STUDENT}', 1797000000000, 3, 4);
    insert into public.tests (slug, title, duration_minutes, marks_per_correct, published)
      values ('old-test', 'Old test', 600, 1, true);
    insert into public.test_questions (test_id, position, question_id, section, stem, options)
      select id, n, 'Q' || n, 'Verbal', 'Stem ' || n, '["a","b","c","d"]'
      from public.tests, generate_series(0, 2) n;
    insert into public.answer_keys (test_id, position, correct)
      select id, n, 1 from public.tests, generate_series(0, 2) n;
  `);
  await db.query("select set_config('test.uid', $1, false)", [STUDENT]);
  attempt = (await call<View>("select public.start_attempt('old-test') as out"))
    .id;
  await call(
    `select public.save_answers($1, '[{"position":0,"chosen":1,"seq":7}]') as out`,
    [attempt],
  );

  await db.exec(bundle);
  // The owner may well press Run again.
  await db.exec(bundle);
}, 120_000);

afterAll(async () => {
  await db?.close();
});

describe("the bundle over the live project's rows", () => {
  it("keeps them", async () => {
    expect(await count("sheets")).toBe(1);
    expect(await count("attempts")).toBe(1);
    expect(await count("attempt_answers")).toBe(1);
    expect(await count("test_questions")).toBe(3);
  });

  it("gives back the open attempt with its old answer", async () => {
    const view = await call<View>("select public.get_attempt($1) as out", [
      attempt,
    ]);
    expect(view.status).toBe("in_progress");
    expect(view.questions[0]).toMatchObject({ chosen: 1, seq: 7 });
  });

  it("lets the new app change that answer, add one and submit", async () => {
    const change = (position: number, baseRevision: number, op: string) => ({
      position,
      chosen: 1,
      number: null,
      flagged: false,
      seq: 8,
      baseRevision,
      clientId: CLIENT,
      operationId: op,
    });
    const view = await call<{
      questions: { revision: number }[];
    }>("select public.get_attempt($1) as out", [attempt]);
    const saved = await call<{ saved: boolean; conflicts: unknown[] }>(
      "select public.save_answers($1, $2::jsonb) as out",
      [
        attempt,
        JSON.stringify([
          change(0, view.questions[0]!.revision, OPERATION),
          change(1, view.questions[1]!.revision, OPERATION.replace("f1", "f2")),
        ]),
      ],
    );
    expect(saved).toMatchObject({ saved: true, conflicts: [] });

    const done = await call<View>("select public.submit_attempt($1) as out", [
      attempt,
    ]);
    expect(done.status).toBe("submitted");
    expect(done.result).toMatchObject({ correct: 2, blank: 1, score: 2 });
  });
});
