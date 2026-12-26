// @vitest-environment node
// T-197 box H: one student's whole path against the real migrations in PGlite.
// An editor saves and publishes a test, a student takes it, sees it in their
// history, exports their data and deletes it.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const EDITOR = "00000000-0000-0000-0000-00000000000e";
const STUDENT = "00000000-0000-0000-0000-00000000000a";
const CLIENT = "30000000-0000-4000-8000-000000000010";
const folder = fileURLToPath(
  new URL("../../../supabase/migrations/", import.meta.url),
);

let db: PGlite;

async function as<T>(
  who: string,
  call: string,
  params: unknown[] = [],
  aal: "aal1" | "aal2" = who === EDITOR ? "aal2" : "aal1",
) {
  await db.query("select set_config('test.uid', $1, false)", [who]);
  await db.query("select set_config('test.aal', $1, false)", [aal]);
  await db.exec("set role authenticated");
  try {
    const { rows } = await db.query<{ out: T }>(
      `select ${call} as out`,
      params,
    );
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
    create function auth.jwt() returns jsonb language sql stable
      as $$ select jsonb_build_object('aal', coalesce(nullif(current_setting('test.aal', true), ''), 'aal1')) $$;
    grant usage on schema auth, public to anon, authenticated;
    grant execute on function auth.uid() to anon, authenticated;
    grant execute on function auth.jwt() to anon, authenticated;
    insert into auth.users values ('${EDITOR}'), ('${STUDENT}');
  `);
  for (const name of readdirSync(folder).sort()) {
    if (name.endsWith(".sql")) {
      await db.exec(readFileSync(join(folder, name), "utf8"));
    }
  }
  await db.query("insert into public.editors (user_id) values ($1)", [EDITOR]);
}, 60_000);

afterAll(async () => {
  await db?.close();
});

type View = {
  id: string;
  status: string;
  result: { score: number; correct: number; wrong: number; blank: number };
};

describe("the whole path", () => {
  it("goes from a saved test to deleted data", async () => {
    const question = (n: number) => ({
      questionId: `QA-000${n}`,
      section: "verbal",
      stem: `Question ${n}`,
      options: ["a", "b", "c", "d"],
      correct: 0,
      explanation: {},
    });
    await as(EDITOR, "public.editor_save_test($1::jsonb)", [
      JSON.stringify({
        slug: "path",
        title: "Path",
        durationMinutes: 10,
        marksPerCorrect: 1,
        marksLostPerWrong: 0.25,
        questions: [1, 2, 3].map(question),
      }),
    ]);
    await as(EDITOR, "public.editor_set_published('path', true)");

    const open = await as<View>(STUDENT, "public.start_attempt('path')");
    await as(STUDENT, "public.save_answers($1, $2::jsonb)", [
      open.id,
      JSON.stringify([
        {
          position: 0,
          chosen: 0,
          number: null,
          seq: 1,
          flagged: false,
          baseRevision: 0,
          clientId: CLIENT,
          operationId: "70000000-0000-4000-8000-000000000001",
        },
        {
          position: 1,
          chosen: 2,
          number: null,
          seq: 2,
          flagged: false,
          baseRevision: 0,
          clientId: CLIENT,
          operationId: "70000000-0000-4000-8000-000000000002",
        },
      ]),
    ]);
    const done = await as<View>(STUDENT, "public.submit_attempt($1)", [
      open.id,
    ]);
    expect(done.status).toBe("submitted");
    expect(done.result).toMatchObject({ correct: 1, wrong: 1, blank: 1 });
    expect(Number(done.result.score)).toBe(0.75);

    const history = JSON.stringify(
      await as(STUDENT, "public.list_my_attempts()"),
    );
    expect(history).toContain(open.id);
    await as(STUDENT, "public.set_bookmark('QA-0002', true)");
    const exported = JSON.stringify(
      await as(STUDENT, "public.export_my_data()"),
    );
    expect(exported).toContain(open.id);
    expect(exported).toContain("QA-0002");

    await as(STUDENT, "public.delete_my_data()");
    const left = await db.query<{ n: number }>(
      `select (select count(*) from public.attempts where user_id = $1)::int
            + (select count(*) from public.bookmarks where user_id = $1)::int as n`,
      [STUDENT],
    );
    expect(left.rows[0].n).toBe(0);
  });
});
