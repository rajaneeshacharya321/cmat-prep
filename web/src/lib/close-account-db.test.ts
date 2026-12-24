// @vitest-environment node
// delete_my_account (T-219) on a real Postgres: the real migrations in PGlite.
// Supabase's auth schema and roles are stood in for by a few lines of SQL.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const ALICE = "00000000-0000-0000-0000-00000000000a";
const BOB = "00000000-0000-0000-0000-00000000000b";
const folder = fileURLToPath(
  new URL("../../../supabase/migrations/", import.meta.url),
);
const files = readdirSync(folder)
  .filter((name) => name.endsWith(".sql"))
  .sort();

let db: PGlite;

async function close(role: "anon" | "authenticated", user: string | null) {
  await db.query("select set_config('test.uid', $1, false)", [user ?? ""]);
  await db.exec(`set role ${role}`);
  try {
    const { rows } = await db.query<{ out: unknown }>(
      "select public.delete_my_account() as out",
    );
    return rows[0]?.out;
  } finally {
    await db.exec("reset role");
  }
}

async function rowsOf(table: string, column: string, user: string) {
  const { rows } = await db.query<{ n: number }>(
    `select count(*)::int as n from ${table} where ${column} = $1`,
    [user],
  );
  return rows[0]!.n;
}

const OWNED = [
  ["auth.users", "id"],
  ["public.sheets", "user_id"],
  ["public.profiles", "user_id"],
  ["public.consents", "user_id"],
  ["public.bookmarks", "user_id"],
  ["public.question_reports", "user_id"],
  ["public.editors", "user_id"],
] as const;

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
  `);
  for (const name of files)
    await db.exec(readFileSync(join(folder, name), "utf8"));
}, 60_000);

afterAll(async () => {
  await db?.close();
});

beforeEach(async () => {
  await db.exec(`
    truncate auth.users cascade;
    insert into auth.users values ('${ALICE}'), ('${BOB}');
    insert into public.sheets (user_id, at_ms, score, total, answered)
    values ('${ALICE}', 1766000000000, 7, 10, 9), ('${BOB}', 1766100000000, 4, 10, 8);
    insert into public.profiles (user_id, exam_date, exam_date_at)
    values ('${ALICE}', '2027-05-20', 1766000000000), ('${BOB}', '2027-06-01', 1766100000000);
    insert into public.consents (user_id, kind, version, accepted)
    values ('${ALICE}', 'terms', 'v1', true), ('${BOB}', 'terms', 'v1', true);
    insert into public.bookmarks (user_id, question_id)
    values ('${ALICE}', 'q-alice'), ('${BOB}', 'q-bob');
    insert into public.question_reports (user_id, question_id, kind, note)
    values ('${ALICE}', 'q-alice', 'typo', 'a'), ('${BOB}', 'q-bob', 'typo', 'b');
    insert into public.editors (user_id) values ('${ALICE}');
  `);
});

describe("delete_my_account", () => {
  it("removes the sign-in and every row of the caller, nobody else's", async () => {
    expect(await close("authenticated", ALICE)).toEqual({ closed: true });
    for (const [table, column] of OWNED) {
      expect([table, await rowsOf(table, column, ALICE)]).toEqual([table, 0]);
    }
    for (const [table, column] of OWNED.filter(
      ([t]) => t !== "public.editors",
    )) {
      expect([table, await rowsOf(table, column, BOB)]).toEqual([table, 1]);
    }
  });

  it("refuses a caller with no user", async () => {
    await expect(close("authenticated", null)).rejects.toThrow("not_signed_in");
    expect(await rowsOf("auth.users", "id", ALICE)).toBe(1);
  });

  it("cannot be run by a signed-out visitor", async () => {
    await expect(close("anon", ALICE)).rejects.toThrow(/permission denied/i);
    expect(await rowsOf("auth.users", "id", ALICE)).toBe(1);
  });
});
