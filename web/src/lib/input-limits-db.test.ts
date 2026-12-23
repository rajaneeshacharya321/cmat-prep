// @vitest-environment node
// What a browser may WRITE into sheets and profiles (docs/BACKEND.md box 14).
// Row level security decides whose rows a student can touch; the constraints and
// the trigger in 20261220000100_input_limits.sql decide what they can put in them.
// Runs the real migrations in PGlite, with Supabase's roles stood in for.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const ALICE = "00000000-0000-0000-0000-00000000000a";
const BOB = "00000000-0000-0000-0000-00000000000b";
const LIMITS = "20261220000100_input_limits.sql";
const YEAR_2100_MS = 4102444800000;

const folder = fileURLToPath(
  new URL("../../../supabase/migrations/", import.meta.url),
);
const files = readdirSync(folder)
  .filter((name) => name.endsWith(".sql"))
  .sort();

let db: PGlite;

type Row = Record<string, unknown>;
type Result = { rows: Row[]; affectedRows?: number };

async function asStudent(
  uid: string,
  sql: string,
  params: unknown[] = [],
): Promise<Result> {
  await db.query("select set_config('test.uid', $1, false)", [uid]);
  await db.exec("set role authenticated");
  try {
    return await db.query<Row>(sql, params);
  } finally {
    await db.exec("reset role");
  }
}
const alice = (sql: string, params?: unknown[]) =>
  asStudent(ALICE, sql, params);
const count = async (sql: string, params: unknown[] = []) =>
  Number((await db.query<Row>(sql, params)).rows[0]?.n);
const sheetCount = () =>
  count("select count(*) as n from public.sheets where user_id = $1", [ALICE]);

const addSheet = (values: {
  score?: number;
  total?: number;
  answered?: number | null;
  weakest?: string | null;
  name?: string | null;
  parts?: unknown;
  at_ms?: number;
}) =>
  alice(
    `insert into public.sheets (at_ms, score, total, answered, weakest, name, parts)
     values ($1, $2, $3, $4, $5, $6, $7::jsonb)`,
    [
      values.at_ms ?? 1_800_000_000_000,
      values.score ?? 3,
      values.total ?? 8,
      values.answered ?? null,
      values.weakest ?? null,
      values.name ?? null,
      values.parts === undefined ? null : JSON.stringify(values.parts),
    ],
  );

const part = (n: number) => ({ category: `Category ${n}`, right: 1, total: 2 });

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
  for (const name of files)
    await db.exec(readFileSync(join(folder, name), "utf8"));
}, 60_000);

afterAll(async () => {
  await db?.close();
});

beforeEach(async () => {
  await db.exec(`
    truncate public.sheets, public.profiles;
    insert into public.sheets (user_id, at_ms, score, total)
      values ('${ALICE}', 1, 5, 10), ('${BOB}', 2, 7, 10);
    insert into public.profiles (user_id, exam_date, exam_date_at)
      values ('${ALICE}', '2027-05-30', 1000), ('${BOB}', '2027-06-01', 2000);
  `);
});

describe("the limits migration", () => {
  it("can be run again", async () => {
    const sql = readFileSync(join(folder, LIMITS), "utf8");
    await db.exec(sql);
    await db.exec(sql);
    expect(
      await count(
        `select count(*) as n from pg_constraint
         where conname = any(array['sheets_score_within_total', 'sheets_total_cap',
           'sheets_answered_within_total', 'sheets_text_caps', 'sheets_parts_shape',
           'sheets_at_ms_range', 'profiles_exam_date_range', 'profiles_exam_date_at_range'])`,
      ),
    ).toBe(8);
    expect(
      await count(
        "select count(*) as n from pg_trigger where tgname = 'sheets_cap' and not tgisinternal",
      ),
    ).toBe(1);
  });
  it("does not let a student run the trigger function by hand", async () => {
    await expect(alice("select public.sheets_cap()")).rejects.toThrow(
      /permission denied/,
    );
  });
});

describe("sheets the app really writes", () => {
  it("takes a sample-test sheet with parts, answered and a name", async () => {
    await addSheet({
      score: 5,
      total: 8,
      answered: 8,
      weakest: "General awareness",
      name: "Sample test",
      parts: [part(1), part(2), part(3), part(4)],
    });
    expect(await sheetCount()).toBe(2);
  });
  it("takes an old sheet with nothing but the basics", async () => {
    await addSheet({ score: 4, total: 10 });
    expect(await sheetCount()).toBe(2);
  });
  it("takes a perfect sheet, a zero sheet and the edges of every limit", async () => {
    await addSheet({ at_ms: 10, score: 1000, total: 1000, answered: 1000 });
    await addSheet({ at_ms: 11, score: 0, total: 0 });
    await addSheet({
      at_ms: YEAR_2100_MS,
      weakest: "w".repeat(120),
      name: "n".repeat(120),
      parts: Array.from({ length: 50 }, (_, i) => part(i)),
    });
    expect(await sheetCount()).toBe(4);
  });
});

describe("sheets nobody should be able to store", () => {
  const check = /violates check constraint/;
  it.each([
    ["a score above the total", { score: 9, total: 8 }],
    ["more than 1000 questions", { score: 1, total: 1001 }],
    ["more answered than asked", { score: 1, total: 8, answered: 9 }],
    ["a 121 character name", { name: "n".repeat(121) }],
    ["a 121 character weakest part", { weakest: "w".repeat(121) }],
    ["parts that are an object", { parts: { category: "Verbal" } }],
    ["parts that are a string", { parts: "Verbal" }],
    [
      "more than 50 parts",
      { parts: Array.from({ length: 51 }, (_, i) => part(i)) },
    ],
    [
      "parts over 8000 characters",
      { parts: [{ category: "x".repeat(8100), right: 1, total: 2 }] },
    ],
    ["a negative time", { at_ms: -1 }],
    ["a time after the year 2100", { at_ms: YEAR_2100_MS + 1 }],
  ])("refuses %s", async (_label, values) => {
    await expect(addSheet(values)).rejects.toThrow(check);
    expect(await sheetCount()).toBe(1);
  });
  it("still refuses them when a row is changed by someone with more rights", async () => {
    await expect(
      db.query("update public.sheets set score = 999 where at_ms = 1"),
    ).rejects.toThrow(check);
    await expect(
      db.query(
        "update public.sheets set name = repeat('n', 500) where at_ms = 1",
      ),
    ).rejects.toThrow(check);
  });
});

describe("profiles", () => {
  const change = (sql: string, params: unknown[] = []) =>
    alice(`update public.profiles ${sql} where user_id = '${ALICE}'`, params);
  const stored = async () =>
    (
      await db.query<Row>(
        "select exam_date::text as d, exam_date_at::text as at from public.profiles where user_id = $1",
        [ALICE],
      )
    ).rows[0];

  it("takes a normal exam date and a cleared one", async () => {
    await change("set exam_date = '2027-05-30', exam_date_at = 5000");
    expect(await stored()).toEqual({ d: "2027-05-30", at: "5000" });
    await change("set exam_date = null, exam_date_at = 6000");
    expect(await stored()).toEqual({ d: null, at: "6000" });
  });
  it("takes the edges of the window", async () => {
    await change("set exam_date = '2020-01-01'");
    await change("set exam_date = '2099-12-31'");
    await change(`set exam_date_at = ${YEAR_2100_MS}`);
    expect((await stored())?.d).toBe("2099-12-31");
  });
  it.each([
    ["a date before 2020", "set exam_date = '2019-12-31'"],
    ["a date in the year 2100", "set exam_date = '2100-01-01'"],
    ["a negative change time", "set exam_date_at = -1"],
    ["a change time after 2100", `set exam_date_at = ${YEAR_2100_MS + 1}`],
  ])("refuses %s", async (_label, set) => {
    await expect(change(set)).rejects.toThrow(/violates check constraint/);
    expect(await stored()).toEqual({ d: "2027-05-30", at: "1000" });
  });
  it("refuses a first profile with an absurd date", async () => {
    await db.query("delete from public.profiles where user_id = $1", [ALICE]);
    await expect(
      alice(
        "insert into public.profiles (exam_date, exam_date_at) values ('1999-01-01', 1)",
      ),
    ).rejects.toThrow(/violates check constraint/);
  });
});

describe("the sheet cap", () => {
  const fill = (user: string, from: number, to: number) =>
    db.query(
      `insert into public.sheets (user_id, at_ms, score, total)
       select $1, n, 1, 1 from generate_series($2::int, $3::int) n`,
      [user, from, to],
    );

  it("lets a student hold exactly 1000 sheets and refuses the 1001st", async () => {
    await fill(ALICE, 10, 1008); // 999 more, with the one already there
    expect(await sheetCount()).toBe(1000);
    await expect(addSheet({ at_ms: 5_000 })).rejects.toThrow(/too_many_sheets/);
    expect(await sheetCount()).toBe(1000);
  });
  it("leaves re-sending a stored sheet a harmless no-op at the cap", async () => {
    await fill(ALICE, 10, 1008);
    const again = await alice(
      `insert into public.sheets (user_id, at_ms, score, total) values ($1, 10, 1, 1)
       on conflict (user_id, at_ms) do nothing`,
      [ALICE],
    );
    expect(again.affectedRows).toBe(0);
    expect(await sheetCount()).toBe(1000);
  });
  it("counts each student separately", async () => {
    await fill(ALICE, 10, 1008);
    await asStudent(
      BOB,
      "insert into public.sheets (at_ms, score, total) values (50, 1, 1)",
    );
    expect(
      await count(
        "select count(*) as n from public.sheets where user_id = $1",
        [BOB],
      ),
    ).toBe(2);
  });
  it("gives the room back when a sheet is deleted", async () => {
    await fill(ALICE, 10, 1008);
    await alice("delete from public.sheets where at_ms = 10");
    await addSheet({ at_ms: 5_000 });
    expect(await sheetCount()).toBe(1000);
  });
});
