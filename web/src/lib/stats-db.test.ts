// @vitest-environment node
// editor_question_stats (t237) on a real Postgres, and the warning rule.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { parseStats, warning, type QuestionStat } from "./stats-client";

const EDITOR = "00000000-0000-0000-0000-00000000000e";
const ALICE = "00000000-0000-0000-0000-00000000000a";
const BOB = "00000000-0000-0000-0000-00000000000b";
const CLIENT = "30000000-0000-4000-8000-00000000000b";
let opCounter = 1;
const nextOp = () =>
  `50000000-0000-4000-8000-${String(opCounter++).padStart(12, "0")}`;
const TEST = "10000000-0000-0000-0000-000000000001";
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
  aal: "aal1" | "aal2" = user === EDITOR ? "aal2" : "aal1",
): Promise<T> {
  await db.query("select set_config('test.uid', $1, false)", [user ?? ""]);
  await db.query("select set_config('test.aal', $1, false)", [aal]);
  await db.exec(`set role ${role}`);
  try {
    const { rows } = await db.query<{ out: T }>(sql, params);
    return rows[0]?.out as T;
  } finally {
    await db.exec("reset role");
  }
}

const stats = (user: string | null, slug = "one") =>
  call<unknown>(
    "authenticated",
    user,
    "select public.editor_question_stats($1) as out",
    [slug],
  );

async function take(
  user: string,
  answers: {
    position: number;
    chosen?: number | null;
    number?: number | null;
    seq: number;
    flagged?: boolean;
  }[],
  submit = true,
) {
  const { id } = await call<{ id: string }>(
    "authenticated",
    user,
    "select public.start_attempt('one') as out",
  );
  await call(
    "authenticated",
    user,
    "select public.save_answers($1, $2::jsonb) as out",
    [
      id,
      JSON.stringify(
        answers.map((answer) => ({
          ...answer,
          flagged: answer.flagged ?? false,
          baseRevision: 0,
          clientId: CLIENT,
          operationId: nextOp(),
        })),
      ),
    ],
  );
  if (submit) {
    await call(
      "authenticated",
      user,
      "select public.submit_attempt($1) as out",
      [id],
    );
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
    alter default privileges in schema public grant all on tables to anon, authenticated;
    alter default privileges in schema public grant execute on functions to anon, authenticated;
    insert into auth.users values ('${EDITOR}'), ('${ALICE}'), ('${BOB}');
  `);
  for (const file of files) {
    await db.exec(readFileSync(join(folder, file), "utf8"));
  }
  await db.exec(`
    insert into public.editors (user_id) values ('${EDITOR}');
    insert into public.tests (id, slug, title, duration_minutes, marks_per_correct, marks_lost_per_wrong, published)
      values ('${TEST}', 'one', 'One', 90, 1, 0.25, true);
    insert into public.test_questions (test_id, position, question_id, section, stem, options, kind)
      values ('${TEST}', 0, 'q-a', 'verbal', 'A?', '["1","2","3","4"]', 'choice'),
             ('${TEST}', 1, 'q-n', 'maths', 'N?', '[]', 'numeric');
    insert into public.answer_keys (test_id, position, correct, correct_number, tolerance)
      values ('${TEST}', 0, 0, null, 0), ('${TEST}', 1, null, 5, 0);
  `);
}, 60_000);

afterAll(() => db.close());

describe("editor_question_stats", () => {
  it("shows zeros before anyone has finished", async () => {
    const value = parseStats(await stats(EDITOR));
    expect(value?.attempts).toBe(0);
    expect(value?.questions.map((q) => [q.right, q.wrong, q.blank])).toEqual([
      [0, 0, 0],
      [0, 0, 0],
    ]);
  });

  it("counts finished attempts only, with no student in the answer", async () => {
    await take(ALICE, [
      { position: 0, chosen: 2, seq: 1 },
      { position: 1, number: 5, seq: 1 },
    ]);
    await take(BOB, [{ position: 0, chosen: 0, seq: 1 }], false);
    const raw = await stats(EDITOR);
    expect(JSON.stringify(raw)).not.toContain(ALICE);
    const value = parseStats(raw);
    expect(value?.attempts).toBe(1);
    expect(value?.questions[0]).toMatchObject({
      right: 0,
      wrong: 1,
      blank: 0,
      correct: 0,
      picks: [0, 0, 1, 0],
    });
    expect(value?.questions[1]).toMatchObject({
      right: 1,
      wrong: 0,
      blank: 0,
      correctNumber: 5,
      picks: [],
    });
  });

  it("is for editors only", async () => {
    await expect(stats(ALICE)).rejects.toThrow("not_editor");
    await expect(stats(null)).rejects.toThrow("not_signed_in");
    await expect(stats(EDITOR, "none")).rejects.toThrow("not_found");
    await expect(
      call("anon", null, "select public.editor_question_stats('one') as out"),
    ).rejects.toThrow(/permission denied/);
  });

  it("requires AAL2 for editor statistics", async () => {
    await expect(
      call(
        "authenticated",
        EDITOR,
        "select public.editor_question_stats('one') as out",
        [],
        "aal1",
      ),
    ).rejects.toThrow("editor_mfa_required");
    await expect(stats(EDITOR)).resolves.toBeDefined();
  });
});

describe("warning", () => {
  const question: QuestionStat = {
    position: 0,
    section: "verbal",
    stem: "A?",
    options: ["1", "2", "3", "4"],
    kind: "choice",
    correct: 0,
    correctNumber: null,
    right: 3,
    wrong: 7,
    blank: 0,
    picks: [3, 5, 2, 0],
  };

  it("waits for ten answers", () => {
    expect(warning({ ...question, wrong: 6 })).toBeNull();
    expect(warning(question)).toContain("wrong option");
  });

  it("flags a very hard question, and leaves a fair one alone", () => {
    expect(
      warning({ ...question, right: 1, wrong: 9, picks: [1, 1, 1, 1] }),
    ).toContain("one in five");
    expect(
      warning({ ...question, kind: "numeric", right: 1, wrong: 9, picks: [] }),
    ).toContain("one in five");
    expect(warning({ ...question, picks: [6, 2, 2, 0] })).toBeNull();
  });
});
