// @vitest-environment node
// start_attempt on a withdrawn test, on a real Postgres (t512).
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const ALICE = "00000000-0000-0000-0000-00000000000a";
const BOB = "00000000-0000-0000-0000-00000000000b";
const TEST = "10000000-0000-0000-0000-000000000001";
const folder = fileURLToPath(
  new URL("../../../supabase/migrations/", import.meta.url),
);

let db: PGlite;

async function start(user: string): Promise<{ id: string; status: string }> {
  await db.query("select set_config('test.uid', $1, false)", [user]);
  await db.exec("set role authenticated");
  try {
    const { rows } = await db.query<{ out: { id: string; status: string } }>(
      "select public.start_attempt('mock-1') as out",
    );
    return rows[0]!.out;
  } finally {
    await db.exec("reset role");
  }
}

const withdraw = () => db.exec("update public.tests set published = false");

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
    insert into auth.users values ('${ALICE}'), ('${BOB}');
  `);
  for (const name of readdirSync(folder)
    .filter((n) => n.endsWith(".sql"))
    .sort())
    await db.exec(readFileSync(join(folder, name), "utf8"));
}, 60_000);

afterAll(async () => {
  await db?.close();
});

beforeEach(async () => {
  await db.exec(`
    truncate public.tests cascade;
    insert into public.tests values
      ('${TEST}', 'mock-1', 'Mock 1', 90, 1, 0.25, true);
    insert into public.test_questions
      values ('${TEST}', 0, 'QA-0', 'verbal', 'stem', '["a","b","c","d"]');
    insert into public.answer_keys values ('${TEST}', 0, 1, '{}');
  `);
});

describe("a test withdrawn while a student is taking it", () => {
  it("opens the same attempt again, and nobody new", async () => {
    const first = await start(ALICE);
    await withdraw();
    expect((await start(ALICE)).id).toBe(first.id);
    await expect(start(BOB)).rejects.toThrow(/not_found/);
  });

  it("shows the finished attempt once its time is up, and starts none", async () => {
    const first = await start(ALICE);
    await db.exec(
      "update public.attempts set started_at = now() - interval '3 hours', ends_at = now() - interval '1 hour'",
    );
    await withdraw();
    const view = await start(ALICE);
    expect(view.id).toBe(first.id);
    expect(view.status).not.toBe("in_progress");
    await expect(start(ALICE)).rejects.toThrow(/not_found/);
  });
});
