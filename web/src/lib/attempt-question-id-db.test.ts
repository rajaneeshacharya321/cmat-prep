// @vitest-environment node
// The finished attempt names its questions, an open one does not (t204).
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { parseAttemptView } from "./attempt-run";

const STUDENT = "00000000-0000-0000-0000-00000000000a";
const EDITOR = "00000000-0000-0000-0000-00000000000e";
const folder = fileURLToPath(
  new URL("../../../supabase/migrations/", import.meta.url),
);

let db: PGlite;

async function as(
  who: string,
  call: string,
  params: unknown[] = [],
  aal: "aal1" | "aal2" = who === EDITOR ? "aal2" : "aal1",
) {
  await db.query("select set_config('test.uid', $1, false)", [who]);
  await db.query("select set_config('test.aal', $1, false)", [aal]);
  await db.exec("set role authenticated");
  try {
    const { rows } = await db.query<{ out: unknown }>(
      `select ${call} as out`,
      params,
    );
    return rows[0]?.out;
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

describe("question ids on an attempt", () => {
  it("come with the answers, not before", async () => {
    await as(EDITOR, "public.editor_save_test($1::jsonb)", [
      JSON.stringify({
        slug: "ids",
        title: "Ids",
        durationMinutes: 10,
        marksPerCorrect: 1,
        marksLostPerWrong: 0,
        questions: [
          {
            questionId: "QA-0001",
            section: "verbal",
            stem: "Question",
            options: ["a", "b", "c", "d"],
            correct: 0,
            explanation: {},
          },
        ],
      }),
    ]);
    await as(EDITOR, "public.editor_set_published('ids', true)");

    const open = parseAttemptView(
      await as(STUDENT, "public.start_attempt('ids')"),
    );
    expect(open?.questions[0]).not.toHaveProperty("questionId");

    const done = parseAttemptView(
      await as(STUDENT, "public.submit_attempt($1)", [open?.id]),
    );
    expect(done?.questions[0].questionId).toBe("QA-0001");
  });
});
