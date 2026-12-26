// @vitest-environment node
// attempt_section_scores (queue task t47) on a real Postgres: the real migrations
// in PGlite, then a student, a stranger and a signed-out caller. Attempts are
// started, saved and submitted through the real functions, so the sections come
// from the real grading. Supabase's auth schema and roles are stood in for by a
// few lines of SQL.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const ALICE = "00000000-0000-0000-0000-00000000000a";
const BOB = "00000000-0000-0000-0000-00000000000b";
const MISSING = "99999999-9999-9999-9999-999999999999";
const CLIENT = "30000000-0000-4000-8000-00000000000d";
let opCounter = 1;
const nextOp = () =>
  `50000000-0000-4000-8000-${String(opCounter++).padStart(12, "0")}`;
const folder = fileURLToPath(
  new URL("../../../supabase/migrations/", import.meta.url),
);
const files = readdirSync(folder)
  .filter((name) => name.endsWith(".sql"))
  .sort();

const SECRET_EXPLANATION = "SECRET-EXPLANATION-t47";

let db: PGlite;

type Section = {
  section: string;
  total: number;
  answered: number;
  correct: number;
  wrong: number;
  blank: number;
  marks: number;
};
type View = { id: string; status: string; result: { score: number } | null };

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

const scores = (user: string | null, id: string) =>
  call<Section[]>(
    user ? "authenticated" : "anon",
    user,
    "select public.attempt_section_scores($1) as out",
    [id],
  );
const start = (user: string, slug: string) =>
  call<View>("authenticated", user, "select public.start_attempt($1) as out", [
    slug,
  ]);
const save = (user: string, id: string, answers: unknown[]) =>
  call(
    "authenticated",
    user,
    "select public.save_answers($1, $2::jsonb) as out",
    [
      id,
      JSON.stringify(
        answers.map((raw) => ({
          ...(raw as Record<string, unknown>),
          flagged: (raw as Record<string, unknown>).flagged ?? false,
          baseRevision: 0,
          clientId: CLIENT,
          operationId: nextOp(),
        })),
      ),
    ],
  );
const submit = (user: string, id: string) =>
  call<View>("authenticated", user, "select public.submit_attempt($1) as out", [
    id,
  ]);

// "mock-1": six questions in three sections, marks +1 and -0.25.
//   pos 0,1 Verbal (key 1, key 0)   pos 2,3 Quant (key 3, numeric 12.5 +-0.1)
//   pos 4,5 Logic (key 2, key 1)
async function seed() {
  await db.exec(`
    truncate public.tests cascade;
    insert into public.tests (id, slug, title, duration_minutes, marks_per_correct, marks_lost_per_wrong, published)
    values ('10000000-0000-0000-0000-000000000001', 'mock-1', 'Mock 1', 90, 1, 0.25, true),
           ('10000000-0000-0000-0000-000000000002', 'empty', 'Empty', 90, 1, 0.25, true);
    insert into public.test_questions (test_id, position, question_id, section, stem, options, kind)
    values
      ('10000000-0000-0000-0000-000000000001', 0, 'q0', 'Verbal', 's0', '["a","b","c","d"]', 'choice'),
      ('10000000-0000-0000-0000-000000000001', 1, 'q1', 'Verbal', 's1', '["a","b","c","d"]', 'choice'),
      ('10000000-0000-0000-0000-000000000001', 2, 'q2', 'Quant', 's2', '["a","b","c","d"]', 'choice'),
      ('10000000-0000-0000-0000-000000000001', 3, 'q3', 'Quant', 's3', '[]', 'numeric'),
      ('10000000-0000-0000-0000-000000000001', 4, 'q4', 'Logic', 's4', '["a","b","c","d"]', 'choice'),
      ('10000000-0000-0000-0000-000000000001', 5, 'q5', 'Logic', 's5', '["a","b","c","d"]', 'choice');
    insert into public.answer_keys (test_id, position, correct, correct_number, tolerance, explanation)
    values
      ('10000000-0000-0000-0000-000000000001', 0, 1, null, 0, '"${SECRET_EXPLANATION}"'),
      ('10000000-0000-0000-0000-000000000001', 1, 0, null, 0, '"${SECRET_EXPLANATION}"'),
      ('10000000-0000-0000-0000-000000000001', 2, 3, null, 0, '"${SECRET_EXPLANATION}"'),
      ('10000000-0000-0000-0000-000000000001', 3, null, 12.5, 0.1, '"${SECRET_EXPLANATION}"'),
      ('10000000-0000-0000-0000-000000000001', 4, 2, null, 0, '"${SECRET_EXPLANATION}"'),
      ('10000000-0000-0000-0000-000000000001', 5, 1, null, 0, '"${SECRET_EXPLANATION}"');
  `);
}

// Alice answers: Verbal one right one wrong; Quant both right (the number is inside
// the tolerance); Logic one blank, one wrong.
const ALICE_ANSWERS = [
  { position: 0, chosen: 1, seq: 1 },
  { position: 1, chosen: 2, seq: 1 },
  { position: 2, chosen: 3, seq: 1 },
  { position: 3, number: 12.55, seq: 1 },
  { position: 5, chosen: 0, seq: 1 },
];

async function aliceSubmitted(): Promise<string> {
  const a = await start(ALICE, "mock-1");
  await save(ALICE, a.id, ALICE_ANSWERS);
  await submit(ALICE, a.id);
  return a.id;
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
    await expect(scores(null, MISSING)).rejects.toThrow(/permission denied/i);
  });

  it("says not_signed_in when the signed-in role has no user", async () => {
    await expect(
      call(
        "authenticated",
        null,
        "select public.attempt_section_scores($1) as out",
        [MISSING],
      ),
    ).rejects.toThrow(/not_signed_in/);
  });

  it("can be run again", async () => {
    const name = files.find((f) => f.endsWith("_attempt_section_scores.sql"));
    expect(name).toBeDefined();
    const id = await aliceSubmitted();
    await db.exec(readFileSync(join(folder, name!), "utf8"));
    await db.exec(readFileSync(join(folder, name!), "utf8"));
    expect(await scores(ALICE, id)).toHaveLength(3);
  });
});

describe("who may see which attempt", () => {
  it("shows the owner a submitted attempt", async () => {
    const id = await aliceSubmitted();
    expect(await scores(ALICE, id)).toHaveLength(3);
  });

  it("refuses an attempt that is still open, so nothing leaks before submit", async () => {
    const a = await start(ALICE, "mock-1");
    await save(ALICE, a.id, ALICE_ANSWERS);
    await expect(scores(ALICE, a.id)).rejects.toThrow(/not_finished/);
  });

  it("answers not_found to another student, the same as for an id that does not exist", async () => {
    const id = await aliceSubmitted();
    await expect(scores(BOB, id)).rejects.toThrow(/not_found/);
    await expect(scores(BOB, MISSING)).rejects.toThrow(/not_found/);
    await expect(scores(ALICE, MISSING)).rejects.toThrow(/not_found/);
  });

  it("does not let a stranger's own attempt show Alice's numbers", async () => {
    const id = await aliceSubmitted();
    const b = await start(BOB, "mock-1");
    await submit(BOB, b.id);
    const bob = await scores(BOB, b.id);
    expect(bob.every((s) => s.correct === 0 && s.answered === 0)).toBe(true);
    expect((await scores(ALICE, id)).some((s) => s.correct > 0)).toBe(true);
  });
});

describe("the numbers", () => {
  it("gives each section's counts and marks, in the order of the test", async () => {
    const id = await aliceSubmitted();
    expect(await scores(ALICE, id)).toEqual([
      {
        section: "Verbal",
        total: 2,
        answered: 2,
        correct: 1,
        wrong: 1,
        blank: 0,
        marks: 0.75,
      },
      {
        section: "Quant",
        total: 2,
        answered: 2,
        correct: 2,
        wrong: 0,
        blank: 0,
        marks: 2,
      },
      {
        section: "Logic",
        total: 2,
        answered: 1,
        correct: 0,
        wrong: 1,
        blank: 1,
        marks: -0.25,
      },
    ]);
  });

  it("adds up to the attempt's score and counts", async () => {
    const id = await aliceSubmitted();
    const view = await call<View>(
      "authenticated",
      ALICE,
      "select public.get_attempt($1) as out",
      [id],
    );
    const rows = await scores(ALICE, id);
    const sum = (key: keyof Section) =>
      rows.reduce((n, r) => n + (r[key] as number), 0);
    expect(sum("marks")).toBe(view.result!.score);
    expect(sum("marks")).toBe(2.5);
    expect(sum("total")).toBe(6);
    expect(sum("correct") + sum("wrong") + sum("blank")).toBe(6);
    expect(rows.every((r) => r.answered === r.correct + r.wrong)).toBe(true);
    expect(rows.every((r) => r.total === r.answered + r.blank)).toBe(true);
  });

  it("uses the marks copied into the attempt, not the test's current ones", async () => {
    const id = await aliceSubmitted();
    await db.exec(
      `update public.tests set marks_per_correct = 10, marks_lost_per_wrong = 5`,
    );
    const rows = await scores(ALICE, id);
    expect(rows.find((r) => r.section === "Verbal")!.marks).toBe(0.75);
  });

  it("marks a blank sheet as all blank and zero marks", async () => {
    const a = await start(ALICE, "mock-1");
    await submit(ALICE, a.id);
    const rows = await scores(ALICE, a.id);
    expect(rows).toHaveLength(3);
    for (const r of rows)
      expect(r).toMatchObject({
        answered: 0,
        correct: 0,
        wrong: 0,
        blank: 2,
        marks: 0,
      });
  });

  it("grades an attempt that ran out of time the same way", async () => {
    const a = await start(ALICE, "mock-1");
    await save(ALICE, a.id, ALICE_ANSWERS);
    await db.query(
      "update public.attempts set ends_at = now() - interval '1 minute' where id = $1",
      [a.id],
    );
    const view = await call<View>(
      "authenticated",
      ALICE,
      "select public.get_attempt($1) as out",
      [a.id],
    );
    expect(view.status).toBe("expired");
    expect((await scores(ALICE, a.id)).reduce((n, r) => n + r.marks, 0)).toBe(
      2.5,
    );
  });

  it("gives an empty list for a test with no questions", async () => {
    const a = await start(ALICE, "empty");
    await submit(ALICE, a.id);
    expect(await scores(ALICE, a.id)).toEqual([]);
  });
});

describe("what leaves the database", () => {
  it("holds only counts and marks, never a key, an explanation or a question", async () => {
    const id = await aliceSubmitted();
    const rows = await scores(ALICE, id);
    for (const row of rows)
      expect(Object.keys(row).sort()).toEqual(
        [
          "answered",
          "blank",
          "correct",
          "marks",
          "section",
          "total",
          "wrong",
        ].sort(),
      );
    const text = JSON.stringify(rows);
    for (const word of [
      SECRET_EXPLANATION,
      "explanation",
      "stem",
      "options",
      "12.5",
      "tolerance",
    ])
      expect(text).not.toContain(word);
  });

  it("changes nothing", async () => {
    const id = await aliceSubmitted();
    const before = await db.query(
      "select * from public.attempts where id = $1",
      [id],
    );
    await scores(ALICE, id);
    await scores(ALICE, id);
    const after = await db.query(
      "select * from public.attempts where id = $1",
      [id],
    );
    expect(after.rows).toEqual(before.rows);
  });
});
