// @vitest-environment node
// editor_delete_test (t394) on a real Postgres, and the POST that reaches it.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { changeTest } from "./editor-api";

const EDITOR = "00000000-0000-0000-0000-00000000000e";
const ALICE = "00000000-0000-0000-0000-00000000000a";
const TEST = "10000000-0000-0000-0000-000000000001";
const folder = fileURLToPath(
  new URL("../../../supabase/migrations/", import.meta.url),
);
const files = readdirSync(folder)
  .filter((name) => name.endsWith(".sql"))
  .sort();

let db: PGlite;

async function as(
  user: string | null,
  sql: string,
  aal: "aal1" | "aal2" = user === EDITOR ? "aal2" : "aal1",
) {
  await db.query("select set_config('test.uid', $1, false)", [user ?? ""]);
  await db.query("select set_config('test.aal', $1, false)", [aal]);
  await db.exec("set role authenticated");
  try {
    const { rows } = await db.query<{ out: unknown }>(sql);
    return rows[0]?.out;
  } finally {
    await db.exec("reset role");
  }
}

const remove = (user: string | null, slug = "one") =>
  as(user, `select public.editor_delete_test('${slug}') as out`);

const left = async () => {
  const { rows } = await db.query<{ out: number }>(
    `select (select count(*) from public.tests)
       + (select count(*) from public.test_questions)
       + (select count(*) from public.answer_keys) as out`,
  );
  return Number(rows[0].out);
};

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
    insert into auth.users values ('${EDITOR}'), ('${ALICE}');
  `);
  for (const file of files) {
    await db.exec(readFileSync(join(folder, file), "utf8"));
  }
  await db.exec(`insert into public.editors (user_id) values ('${EDITOR}')`);
}, 60_000);

beforeEach(async () => {
  await db.exec(`
    truncate public.tests cascade;
    insert into public.tests (id, slug, title, duration_minutes, marks_per_correct, marks_lost_per_wrong, published)
      values ('${TEST}', 'one', 'One', 90, 1, 0.25, false);
    insert into public.test_questions (test_id, position, question_id, section, stem, options)
      values ('${TEST}', 0, 'q-a', 'verbal', 'A?', '["1","2","3","4"]');
    insert into public.answer_keys (test_id, position, correct) values ('${TEST}', 0, 0);
  `);
});
afterAll(() => db.close());

describe("editor_delete_test", () => {
  it("removes an untaken test with its questions and keys", async () => {
    expect(await remove(EDITOR)).toEqual({ slug: "one", deleted: true });
    expect(await left()).toBe(0);
    await expect(remove(EDITOR)).rejects.toThrow("not_found");
  });

  it("keeps a published test and one that has been taken", async () => {
    await db.exec("update public.tests set published = true");
    await expect(remove(EDITOR)).rejects.toThrow("test_published");
    await as(ALICE, "select public.start_attempt('one') as out");
    await db.exec("update public.tests set published = false");
    await expect(remove(EDITOR)).rejects.toThrow("test_has_attempts");
    expect(await left()).toBe(3);
  });

  it("is for editors only", async () => {
    await expect(remove(ALICE)).rejects.toThrow("not_editor");
    await expect(remove(null)).rejects.toThrow("not_signed_in");
    expect(await left()).toBe(3);
  });

  it("requires AAL2 for an editor to delete a test", async () => {
    await expect(
      as(EDITOR, "select public.editor_delete_test('one') as out", "aal1"),
    ).rejects.toThrow("editor_mfa_required");
    await expect(remove(EDITOR)).resolves.toEqual({
      slug: "one",
      deleted: true,
    });
  });
});

describe("changeTest", () => {
  const ask = async (slug: string, body: unknown) => {
    const calls: string[] = [];
    const supabase = {
      rpc: async (name: string) => {
        calls.push(name);
        return { data: {}, error: null };
      },
    } as unknown as Parameters<typeof changeTest>[0];
    const { status } = await changeTest(supabase, slug, body);
    return [status, ...calls];
  };

  it("deletes only when asked in so many words", async () => {
    expect(await ask("one", { delete: true })).toEqual([
      200,
      "editor_delete_test",
    ]);
    expect(await ask("one", { published: false })).toEqual([
      200,
      "editor_set_published",
    ]);
    expect(await ask("one", { delete: "true" })).toEqual([400]);
    expect(await ask("No Slug", { delete: true })).toEqual([404]);
  });
});
