// @vitest-environment node
// my_section_timing (T-499) runs against real migrations in PGlite.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const ALICE = "00000000-0000-0000-0000-00000000000a";
const BOB = "00000000-0000-0000-0000-00000000000b";
const TEST = "10000000-0000-0000-0000-000000000001";
const A1 = "20000000-0000-0000-0000-000000000001";
const A2 = "20000000-0000-0000-0000-000000000002";
const LEGACY = "20000000-0000-0000-0000-000000000003";
const OPEN = "20000000-0000-0000-0000-000000000004";
const OTHER = "20000000-0000-0000-0000-000000000005";
const folder = fileURLToPath(
  new URL("../../../supabase/migrations/", import.meta.url),
);
const files = readdirSync(folder)
  .filter((name) => name.endsWith(".sql"))
  .sort();

let db: PGlite;

async function call<T>(role: "anon" | "authenticated", user: string | null) {
  await db.query("select set_config('test.uid', $1, false)", [user ?? ""]);
  await db.exec(`set role ${role}`);
  try {
    const { rows } = await db.query<{ out: T }>(
      "select public.my_section_timing() as out",
    );
    return rows[0]?.out as T;
  } finally {
    await db.exec("reset role");
  }
}

async function addAttempt(
  id: string,
  user: string,
  status: "submitted" | "in_progress",
  timingEnabled: boolean,
) {
  await db.query(
    `insert into public.attempts
       (id, user_id, test_id, status, ends_at, submitted_at, marks_per_correct, marks_lost_per_wrong, timing_enabled)
     values ($1, $2, $3, $4, '2026-12-24T12:00:00Z', $5, 1, 0.25, $6)`,
    [
      id,
      user,
      TEST,
      status,
      status === "submitted" ? "2026-12-24T12:00:00Z" : null,
      timingEnabled,
    ],
  );
}

async function addTime(
  attempt: string,
  position: number,
  seconds: number | null,
) {
  await db.query(
    `insert into public.attempt_answers (attempt_id, position, client_seq, seconds_spent)
     values ($1, $2, 0, $3)`,
    [attempt, position, seconds],
  );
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
  for (const file of files)
    await db.exec(readFileSync(join(folder, file), "utf8"));
}, 60_000);

beforeEach(async () => {
  await db.exec(`
    truncate public.tests cascade;
    insert into public.tests (id, slug, title, duration_minutes, marks_per_correct, marks_lost_per_wrong, published)
      values ('${TEST}', 'one', 'One', 90, 1, 0.25, true);
    insert into public.test_questions (test_id, position, question_id, section, stem, options)
      values
        ('${TEST}', 0, 'q-verbal', 'Verbal Ability', 'V', '["a","b","c","d"]'),
        ('${TEST}', 1, 'q-logic', 'Logical Reasoning', 'L', '["a","b","c","d"]');
  `);
});

afterAll(() => db.close());

describe("my_section_timing", () => {
  it("returns an honest empty result when no question has tracked time", async () => {
    expect(await call("authenticated", ALICE)).toEqual({
      timedQuestions: 0,
      totalSeconds: 0,
      averageSeconds: null,
      sections: [],
    });
  });

  it("averages timed submitted answers and excludes legacy, open, null and other-user data", async () => {
    await addAttempt(A1, ALICE, "submitted", true);
    await addAttempt(A2, ALICE, "submitted", true);
    await addAttempt(LEGACY, ALICE, "submitted", false);
    await addAttempt(OPEN, ALICE, "in_progress", true);
    await addAttempt(OTHER, BOB, "submitted", true);

    await addTime(A1, 0, 30);
    await addTime(A1, 1, 60);
    await addTime(A2, 0, 90);
    await addTime(A2, 1, null);
    await addTime(LEGACY, 0, 600);
    await addTime(OPEN, 0, 300);
    await addTime(OTHER, 0, 10);

    expect(await call("authenticated", ALICE)).toEqual({
      timedQuestions: 3,
      totalSeconds: 180,
      averageSeconds: 60,
      sections: [
        {
          section: "Logical Reasoning",
          timedQuestions: 1,
          totalSeconds: 60,
          averageSeconds: 60,
        },
        {
          section: "Verbal Ability",
          timedQuestions: 2,
          totalSeconds: 120,
          averageSeconds: 60,
        },
      ],
    });
    expect(await call("authenticated", BOB)).toMatchObject({
      timedQuestions: 1,
      totalSeconds: 10,
      averageSeconds: 10,
    });
  });

  it("refuses anyone signed out", async () => {
    await expect(call("anon", null)).rejects.toThrow(/permission denied/);
    await expect(call("authenticated", null)).rejects.toThrow("not_signed_in");
  });
});
