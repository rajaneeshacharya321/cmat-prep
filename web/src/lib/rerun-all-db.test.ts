// @vitest-environment node
// The owner reruns the whole set on a live database when new files arrive, so
// all of it has to run again over real rows (t398).
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const STUDENT = "00000000-0000-0000-0000-00000000000a";
const EDITOR = "00000000-0000-0000-0000-00000000000e";
const root = fileURLToPath(new URL("../../../supabase/", import.meta.url));
const migrations = readdirSync(join(root, "migrations"))
  .filter((name) => name.endsWith(".sql"))
  .sort();

// PGlite does not record default rights, so this row cannot turn true here.
const unseen = (row: { migration: string }) =>
  row.migration === "20261220000400_default_privileges";

let db: PGlite;

async function runAll() {
  for (const name of migrations) {
    try {
      await db.exec(readFileSync(join(root, "migrations", name), "utf8"));
    } catch (error) {
      throw new Error(`${name}: ${(error as Error).message}`);
    }
  }
}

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

// Every public table's row count, to see that a rerun neither loses nor adds.
async function counts() {
  const { rows } = await db.query<{ name: string }>(
    "select tablename as name from pg_tables where schemaname = 'public' order by 1",
  );
  const out: Record<string, number> = {};
  for (const { name } of rows) {
    const found = await db.query<{ n: number }>(
      `select count(*)::int as n from public."${name}"`,
    );
    out[name] = found.rows[0].n;
  }
  return out;
}

// What a fresh Supabase project already has, as far as the migrations care.
const SUPABASE = `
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
`;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(SUPABASE);
  await runAll();
}, 60_000);

afterAll(async () => {
  await db?.close();
});

describe("all migrations", () => {
  it("run again over a used database and keep its rows", async () => {
    await db.query("insert into public.editors (user_id) values ($1)", [
      EDITOR,
    ]);
    await as(EDITOR, "public.editor_save_test($1::jsonb)", [
      JSON.stringify({
        slug: "rerun",
        title: "Rerun",
        durationMinutes: 10,
        marksPerCorrect: 1,
        marksLostPerWrong: 0.25,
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
    await as(EDITOR, "public.editor_set_published('rerun', true)");
    const open = (await as(STUDENT, "public.start_attempt('rerun')")) as {
      id: string;
    };
    await as(STUDENT, "public.submit_attempt($1)", [open.id]);
    await as(STUDENT, "public.set_bookmark('QA-0001', true)");

    const before = await counts();
    expect(before.attempts).toBe(1);
    expect(before.bookmarks).toBe(1);

    await runAll();
    expect(await counts()).toEqual(before);

    const check = readFileSync(join(root, "checks/setup-check.sql"), "utf8");
    const { rows } = await db.query<{ migration: string; ok: boolean }>(check);
    expect(rows.filter((row) => !row.ok && !unseen(row))).toEqual([]);
  }, 60_000);

  // tools/combine-migrations.mjs joins the files into one paste, which the SQL
  // editor runs as one batch.
  it("run as one pasted file, twice", async () => {
    const bundle = migrations
      .map((name) => readFileSync(join(root, "migrations", name), "utf8"))
      .join("\n");
    const fresh = new PGlite();
    try {
      await fresh.exec(SUPABASE);
      await fresh.exec(bundle);
      await fresh.exec(bundle);
      const check = readFileSync(join(root, "checks/setup-check.sql"), "utf8");
      const { rows } = await fresh.query<{ migration: string; ok: boolean }>(
        check,
      );
      expect(rows.filter((row) => !row.ok && !unseen(row))).toEqual([]);
    } finally {
      await fresh.close();
    }
  }, 120_000);
});
