// @vitest-environment node
// list_my_question_reports on a real Postgres (BACKLOG T-034, t401).
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const ALICE = "00000000-0000-0000-0000-00000000000a";
const BOB = "00000000-0000-0000-0000-00000000000b";
const TEST1 = "10000000-0000-0000-0000-000000000001";
const TEST2 = "10000000-0000-0000-0000-000000000002";
const folder = fileURLToPath(
  new URL("../../../supabase/migrations/", import.meta.url),
);
const files = readdirSync(folder)
  .filter((name) => name.endsWith(".sql"))
  .sort();

let db: PGlite;

type Role = "anon" | "authenticated" | "service_role";
type Mine = { items: Record<string, unknown>[] };

async function count(sql: string) {
  await db.exec(sql);
}

const mine = (user: string | null) =>
  call<Mine>(
    user ? "authenticated" : "anon",
    user,
    "select public.list_my_question_reports() as out",
  );

async function reportAs(user: string, question: string) {
  await call(
    "authenticated",
    user,
    "select public.start_attempt('mock-1') as out",
  );
  await call(
    "authenticated",
    user,
    "select public.report_question($1, 'typo', 'a note') as out",
    [question],
  );
}
async function call<T>(
  role: Role,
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

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role;
    create schema auth;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable
      as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    grant usage on schema auth, public to anon, authenticated, service_role;
    grant execute on function auth.uid() to anon, authenticated, service_role;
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

beforeEach(async () => {
  await db.exec(`
    truncate public.tests cascade;
    truncate public.question_reports;
    insert into auth.users values ('${ALICE}'), ('${BOB}') on conflict do nothing;
    insert into public.tests values
      ('${TEST1}', 'mock-1', 'Mock 1', 90, 1, 0.25, true),
      ('${TEST2}', 'mock-2', 'Mock 2', 90, 1, 0.25, true);
    insert into public.test_questions
      select '${TEST1}', n, 'QA-' || n, case when n < 2 then 'verbal' else 'logical' end,
        'stem ' || n, '["a","b","c","d"]' from generate_series(0, 3) n;
    insert into public.test_questions
      select '${TEST2}', n, 'QB-' || n, case when n < 2 then 'verbal' else 'logical' end,
        'stem ' || n, '["a","b","c","d"]' from generate_series(0, 3) n;
    insert into public.answer_keys
      select '${TEST1}', n, n, '{"why":"secret"}' from generate_series(0, 3) n;
    insert into public.answer_keys
      select '${TEST2}', n, n, '{"why":"secret"}' from generate_series(0, 3) n;
  `);
});

describe("list_my_question_reports", () => {
  it("needs a signed-in student", async () => {
    await expect(mine(null)).rejects.toThrow(/permission denied/i);
  });

  it("shows only the caller's reports, with the stem and no key", async () => {
    await reportAs(ALICE, "QA-1");
    await reportAs(BOB, "QA-2");
    const { items } = await mine(ALICE);
    expect(items).toEqual([
      expect.objectContaining({
        kind: "typo",
        note: "a note",
        status: "open",
        handledAt: null,
        stem: "stem 1",
      }),
    ]);
    expect(Object.keys(items[0]!).sort()).toEqual([
      "createdAt",
      "handledAt",
      "id",
      "kind",
      "note",
      "status",
      "stem",
    ]);
  });

  it("follows the editor's decision and outlives the attempt", async () => {
    await reportAs(ALICE, "QA-1");
    await count(
      "update public.question_reports set status = 'fixed', handled_at = now();" +
        "delete from public.attempts;",
    );
    const { items } = await mine(ALICE);
    expect(items[0]).toMatchObject({ status: "fixed", stem: null });
    expect(items[0]!.handledAt).not.toBeNull();
  });
});
