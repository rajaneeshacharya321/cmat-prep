// @vitest-environment node
// export_my_data and delete_my_data (queue task t43) on a real Postgres: the real
// migrations in PGlite, then two students and a signed-out caller. Supabase's auth
// schema and roles are stood in for by a few lines of SQL.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const ALICE = "00000000-0000-0000-0000-00000000000a";
const BOB = "00000000-0000-0000-0000-00000000000b";
const NEWBIE = "00000000-0000-0000-0000-0000000000cc";
const folder = fileURLToPath(
  new URL("../../../supabase/migrations/", import.meta.url),
);
const files = readdirSync(folder)
  .filter((name) => name.endsWith(".sql"))
  .sort();

// Strings and numbers that exist only in the answer keys. If one of them shows up in
// an export, a key leaked.
const SECRET_EXPLANATION = "SECRET-EXPLANATION-t43";
const SECRET_NUMBER = "31337.5";
const SECRET_STEM = "SECRET-STEM-t43";
const SECRET_OPTION = "SECRET-OPTION-t43";

let db: PGlite;

type Exported = {
  exportedAt: string;
  profile: { examDate: string | null; examDateAt: number } | null;
  consents: { kind: string; version: string; accepted: boolean }[];
  notebook: { done: Record<string, number> } | null;
  bookmarks: { questionId: string }[];
  reports: { questionId: string; note: string | null }[];
  sheets: { atMs: number; score: number; name: string | null }[];
  attempts: {
    id: string;
    test: string;
    title: string;
    status: string;
    score: number | null;
    answers: {
      position: number;
      chosen: number | null;
      number: number | null;
      flagged: boolean;
      secondsSpent: number | null;
    }[];
  }[];
};
type Deleted = {
  deleted: {
    attempts: number;
    answers: number;
    sheets: number;
    profile: number;
    consents: number;
    bookmarks: number;
    reports: number;
    notebook: number;
  };
};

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

const exportOf = (user: string) =>
  call<Exported>(
    "authenticated",
    user,
    "select public.export_my_data() as out",
  );
const deleteOf = (user: string) =>
  call<Deleted>("authenticated", user, "select public.delete_my_data() as out");

async function count(table: string, user: string): Promise<number> {
  const { rows } = await db.query<{ n: number }>(
    table === "attempt_answers"
      ? `select count(*)::int as n from public.attempt_answers x
           join public.attempts a on a.id = x.attempt_id where a.user_id = $1`
      : `select count(*)::int as n from public.${table} where user_id = $1`,
    [user],
  );
  return rows[0]!.n;
}

// Test 1 has a choice question and a numeric one, with keys. Alice has handed in an
// attempt on it (two answers) and has an open attempt on test 2. Bob has an
// attempt with one answer, two sheets and a profile.
async function seed() {
  await db.exec(`
    truncate public.tests cascade;
    truncate public.sheets, public.profiles, public.consents,
      public.bookmarks, public.question_reports,
      public.mistake_notebooks;
    insert into public.tests (id, slug, title, duration_minutes, marks_per_correct, marks_lost_per_wrong, published)
    values
      ('10000000-0000-0000-0000-000000000001', 'mock-1', 'Mock 1', 90, 1, 0.25, true),
      ('10000000-0000-0000-0000-000000000002', 'mock-2', 'Mock 2', 90, 1, 0.25, true);
    insert into public.test_questions (test_id, position, question_id, section, stem, options, kind, unit)
    values
      ('10000000-0000-0000-0000-000000000001', 0, 'q-0', 'Verbal', '${SECRET_STEM}-0',
        '["${SECRET_OPTION}-a","b","c","d"]'::jsonb, 'choice', null),
      ('10000000-0000-0000-0000-000000000001', 1, 'q-1', 'Quant', '${SECRET_STEM}-1',
        '[]'::jsonb, 'numeric', 'm');
    insert into public.answer_keys (test_id, position, correct, correct_number, tolerance, explanation)
    values
      ('10000000-0000-0000-0000-000000000001', 0, 2, null, 0, '"${SECRET_EXPLANATION}"'::jsonb),
      ('10000000-0000-0000-0000-000000000001', 1, null, ${SECRET_NUMBER}, 0.5, '"${SECRET_EXPLANATION}"'::jsonb);

    insert into public.attempts
      (id, user_id, test_id, status, started_at, ends_at, submitted_at,
       marks_per_correct, marks_lost_per_wrong, score, correct_count, wrong_count, blank_count, sections)
    values
      ('30000000-0000-0000-0000-000000000001', '${ALICE}', '10000000-0000-0000-0000-000000000001',
       'submitted', '2026-12-10 10:00+00', '2026-12-10 11:30+00', '2026-12-10 11:00+00',
       1, 0.25, 1.75, 1, 1, 0,
       '{"Verbal": {"total": 1, "correct": 1, "wrong": 0, "blank": 0}}'::jsonb),
      ('30000000-0000-0000-0000-000000000002', '${BOB}', '10000000-0000-0000-0000-000000000001',
       'submitted', '2026-12-11 10:00+00', '2026-12-11 11:30+00', '2026-12-11 11:00+00',
       1, 0.25, 1, 1, 0, 1, '{}'::jsonb);
    insert into public.attempts
      (id, user_id, test_id, status, started_at, ends_at, marks_per_correct, marks_lost_per_wrong)
    values
      ('30000000-0000-0000-0000-000000000003', '${ALICE}', '10000000-0000-0000-0000-000000000002',
       'in_progress', now(), now() + interval '90 minutes', 1, 0.25);
    insert into public.attempt_answers (attempt_id, position, chosen, chosen_number, flagged, client_seq)
    values
      ('30000000-0000-0000-0000-000000000001', 0, 2, null, false, 1),
      ('30000000-0000-0000-0000-000000000001', 1, null, 7.25, true, 2),
      ('30000000-0000-0000-0000-000000000002', 0, 1, null, false, 1);

    insert into public.sheets (user_id, at_ms, score, total, weakest, answered, parts, name)
    values
      ('${ALICE}', 1766000000000, 7, 10, 'Quant', 9, '[{"part":"Quant","right":2,"of":5}]'::jsonb, 'Alice sheet 1'),
      ('${ALICE}', 1766100000000, 8, 10, null, 10, null, 'Alice sheet 2'),
      ('${ALICE}', 1766200000000, 9, 10, null, 10, null, 'Alice sheet 3'),
      ('${BOB}', 1766300000000, 4, 10, 'Verbal', 8, null, 'Bob sheet 1'),
      ('${BOB}', 1766400000000, 5, 10, null, 9, null, 'Bob sheet 2');
    insert into public.mistake_notebooks (user_id, book)
    values ('${ALICE}', '{"entries":[],"done":{"alice":1}}'), ('${BOB}', '{"entries":[],"done":{"bob":2}}');
    insert into public.profiles (user_id, exam_date, exam_date_at)
    values ('${ALICE}', '2027-05-20', 1766000000000), ('${BOB}', '2027-06-01', 1766100000000);
    insert into public.consents (user_id, kind, version, accepted, at)
    values
      ('${ALICE}', 'terms', 'v1', true, '2026-12-01 09:00+00'),
      ('${ALICE}', 'analytics', 'v1', true, '2026-12-02 09:00+00'),
      ('${ALICE}', 'analytics', 'v1', false, '2026-12-03 09:00+00'),
      ('${BOB}', 'terms', 'v1', true, '2026-12-04 09:00+00');
    insert into public.bookmarks (user_id, question_id)
    values ('${ALICE}', 'q-alice'), ('${BOB}', 'q-bob');
    insert into public.question_reports (user_id, question_id, kind, note)
    values
      ('${ALICE}', 'q-alice', 'typo', 'alice note'),
      ('${BOB}', 'q-bob', 'typo', 'bob note');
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
    insert into auth.users values ('${ALICE}'), ('${BOB}'), ('${NEWBIE}');
  `);
  for (const name of files)
    await db.exec(readFileSync(join(folder, name), "utf8"));
}, 60_000);

afterAll(async () => {
  await db?.close();
});

beforeEach(seed);

function keysOf(value: unknown, into: string[] = []): string[] {
  if (Array.isArray(value)) value.forEach((v) => keysOf(v, into));
  else if (value && typeof value === "object")
    for (const [k, v] of Object.entries(value)) {
      into.push(k);
      keysOf(v, into);
    }
  return into;
}

describe("who may call them", () => {
  it.each(["export_my_data", "delete_my_data"])(
    "refuses anon at the door: %s",
    async (fn) => {
      await expect(
        call("anon", null, `select public.${fn}() as out`),
      ).rejects.toThrow(/permission denied/i);
    },
  );

  it.each(["export_my_data", "delete_my_data"])(
    "says not_signed_in when the signed-in role has no user: %s",
    async (fn) => {
      await expect(
        call("authenticated", null, `select public.${fn}() as out`),
      ).rejects.toThrow(/not_signed_in/);
    },
  );

  it("takes no user id, so nobody can be named", async () => {
    await expect(
      call(
        "authenticated",
        ALICE,
        `select public.delete_my_data('${BOB}') as out`,
      ),
    ).rejects.toThrow(/does not exist/i);
    await expect(
      call(
        "authenticated",
        ALICE,
        `select public.export_my_data('${BOB}') as out`,
      ),
    ).rejects.toThrow(/does not exist/i);
    expect(await count("sheets", BOB)).toBe(2);
  });

  it("can be run again", async () => {
    const from = files.findIndex((f) =>
      f.endsWith("_export_delete_my_data.sql"),
    );
    expect(from).toBeGreaterThanOrEqual(0);
    // Later migrations replace these functions, so replaying only the first one
    // would leave the old versions behind: replay all of them, in order, twice.
    const again = files
      .slice(from)
      .map((f) => readFileSync(join(folder, f), "utf8"))
      .filter((sql) =>
        /create or replace function public\.(export|delete)_my_data/.test(sql),
      );
    for (const sql of [...again, ...again]) await db.exec(sql);
    expect((await exportOf(ALICE)).sheets).toHaveLength(3);
  });
});

describe("export_my_data", () => {
  it("returns the caller's profile, sheets, attempts and answers", async () => {
    const out = await exportOf(ALICE);
    expect(out.profile).toMatchObject({
      examDate: "2027-05-20",
      examDateAt: 1766000000000,
    });
    expect(out.sheets.map((s) => s.name)).toEqual([
      "Alice sheet 1",
      "Alice sheet 2",
      "Alice sheet 3",
    ]);
    expect(out.attempts.map((a) => a.test)).toEqual(["mock-1", "mock-2"]);
    expect(out.notebook).toEqual({ entries: [], done: { alice: 1 } });
    const done = out.attempts[0]!;
    expect(done).toMatchObject({
      status: "submitted",
      title: "Mock 1",
      score: 1.75,
    });
    expect(done.answers).toEqual([
      {
        position: 0,
        chosen: 2,
        number: null,
        flagged: false,
        secondsSpent: null,
      },
      {
        position: 1,
        chosen: null,
        number: 7.25,
        flagged: true,
        secondsSpent: null,
      },
    ]);
    expect(out.attempts[1]).toMatchObject({
      status: "in_progress",
      score: null,
      answers: [],
    });
    expect(typeof out.exportedAt).toBe("string");
  });

  it("holds nothing of another student", async () => {
    const text = JSON.stringify(await exportOf(ALICE));
    expect(text).not.toContain("Bob");
    expect(text).not.toContain("30000000-0000-0000-0000-000000000002");
    expect(text).not.toContain("2027-06-01");
    const bob = await exportOf(BOB);
    expect(bob.sheets.map((s) => s.name)).toEqual([
      "Bob sheet 1",
      "Bob sheet 2",
    ]);
    expect(bob.attempts.map((a) => a.id)).toEqual([
      "30000000-0000-0000-0000-000000000002",
    ]);
    expect(JSON.stringify(bob)).not.toContain("Alice");
  });

  it("never carries an answer key, an explanation, a stem or an option", async () => {
    for (const user of [ALICE, BOB]) {
      const out = await exportOf(user);
      const text = JSON.stringify(out);
      for (const secret of [
        SECRET_EXPLANATION,
        SECRET_NUMBER,
        SECRET_STEM,
        SECRET_OPTION,
      ])
        expect(text).not.toContain(secret);
      const keys = keysOf(out);
      // "correct" itself is not listed: a graded attempt's sections hold per-section
      // counts under that name (the same counts attempt_view shows), which is not a key.
      for (const forbidden of [
        "correctNumber",
        "tolerance",
        "explanation",
        "stem",
        "options",
        "answer_keys",
      ])
        expect(keys).not.toContain(forbidden);
    }
  });

  it("gives an empty export to a student with no data", async () => {
    const out = await exportOf(NEWBIE);
    expect(out.profile).toBeNull();
    expect(out.sheets).toEqual([]);
    expect(out.attempts).toEqual([]);
  });

  it("changes nothing and gives the same data twice", async () => {
    const before = [
      await count("sheets", ALICE),
      await count("attempts", ALICE),
      await count("attempt_answers", ALICE),
      await count("profiles", ALICE),
    ];
    const first = await exportOf(ALICE);
    const second = await exportOf(ALICE);
    expect({ ...second, exportedAt: null }).toEqual({
      ...first,
      exportedAt: null,
    });
    expect([
      await count("sheets", ALICE),
      await count("attempts", ALICE),
      await count("attempt_answers", ALICE),
      await count("profiles", ALICE),
    ]).toEqual(before);
  });
});

describe("bookmarks and question reports", () => {
  it("exports and deletes only the caller's", async () => {
    const out = await exportOf(ALICE);
    expect(out.bookmarks.map((b) => b.questionId)).toEqual(["q-alice"]);
    expect(out.reports.map((r) => r.note)).toEqual(["alice note"]);
    await deleteOf(ALICE);
    expect(await count("bookmarks", ALICE)).toBe(0);
    expect(await count("question_reports", ALICE)).toBe(0);
    expect(await count("bookmarks", BOB)).toBe(1);
    expect(await count("question_reports", BOB)).toBe(1);
  });
});

describe("delete_my_data", () => {
  it("removes the caller's rows and says how many", async () => {
    expect(await deleteOf(ALICE)).toEqual({
      deleted: {
        attempts: 2,
        answers: 2,
        sheets: 3,
        profile: 1,
        consents: 3,
        bookmarks: 1,
        reports: 1,
        notebook: 1,
        practice: 0,
      },
    });
    expect(await count("sheets", ALICE)).toBe(0);
    expect(await count("profiles", ALICE)).toBe(0);
    expect(await count("attempts", ALICE)).toBe(0);
    expect(await count("attempt_answers", ALICE)).toBe(0);
  });

  it("leaves another student's rows alone", async () => {
    await deleteOf(ALICE);
    expect(await count("sheets", BOB)).toBe(2);
    expect(await count("profiles", BOB)).toBe(1);
    expect(await count("attempts", BOB)).toBe(1);
    expect(await count("attempt_answers", BOB)).toBe(1);
    const bob = await exportOf(BOB);
    expect(bob.attempts[0]!.answers).toHaveLength(1);
  });

  it("is idempotent: the second run deletes nothing", async () => {
    await deleteOf(ALICE);
    expect(await deleteOf(ALICE)).toEqual({
      deleted: {
        attempts: 0,
        answers: 0,
        sheets: 0,
        profile: 0,
        consents: 0,
        bookmarks: 0,
        reports: 0,
        notebook: 0,
        practice: 0,
      },
    });
    expect(await count("sheets", BOB)).toBe(2);
  });

  it("does nothing for a student with no data", async () => {
    expect(await deleteOf(NEWBIE)).toEqual({
      deleted: {
        attempts: 0,
        answers: 0,
        sheets: 0,
        profile: 0,
        consents: 0,
        bookmarks: 0,
        reports: 0,
        notebook: 0,
        practice: 0,
      },
    });
    expect(await count("sheets", ALICE)).toBe(3);
  });

  it("leaves the shared tests, questions and keys, and the sign-in account", async () => {
    await deleteOf(ALICE);
    await deleteOf(BOB);
    const { rows } = await db.query<Record<string, number>>(`
      select
        (select count(*)::int from public.tests) as tests,
        (select count(*)::int from public.test_questions) as questions,
        (select count(*)::int from public.answer_keys) as keys,
        (select count(*)::int from auth.users) as users
    `);
    expect(rows[0]).toEqual({ tests: 2, questions: 2, keys: 2, users: 3 });
  });

  it("gives the student a clean start afterwards", async () => {
    await deleteOf(ALICE);
    const started = await call<{ status: string; questions: unknown[] }>(
      "authenticated",
      ALICE,
      "select public.start_attempt('mock-2') as out",
    );
    expect(started.status).toBe("in_progress");
    const out = await exportOf(ALICE);
    expect(out.sheets).toEqual([]);
    expect(out.profile).toBeNull();
    expect(out.attempts).toHaveLength(1);
  });

  it("leaves an export empty", async () => {
    await deleteOf(ALICE);
    const out = await exportOf(ALICE);
    expect(out.profile).toBeNull();
    expect(out.sheets).toEqual([]);
    expect(out.attempts).toEqual([]);
  });
});
