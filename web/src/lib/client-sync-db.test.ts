// @vitest-environment node
// The sync clients write to tables directly, so their column names, grants and
// row level security only meet on the real database. Two browsers of one
// student: what one holds must reach the other. The stand-in turns the few
// query-builder calls they make into SQL run as `authenticated`; upsert updates
// every column sent, as PostgREST does.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { PGlite } from "@electric-sql/pglite";
import type { SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { SHEETS_KEY } from "./desk";
import { MISTAKES_KEY, parseNotebook } from "./mistake-notebook";
import { syncNotebook } from "./notebook-sync-client";
import { syncProfile, syncStudyProfile } from "./profile-sync-client";
import { syncSheets } from "./sheet-sync-client";
import { STUDY_PROFILE_KEY } from "./study-profile";
import { stubBrowser } from "./test-support";

const STUDENT = "00000000-0000-0000-0000-00000000000a";
const folder = fileURLToPath(
  new URL("../../../supabase/migrations/", import.meta.url),
);
let db: PGlite;
const failures: string[] = [];

type Row = Record<string, unknown>;

async function run(sql: string, values: unknown[]) {
  await db.query("select set_config('test.uid', $1, false)", [STUDENT]);
  await db.exec("set role authenticated");
  try {
    // PostgREST sends a date column as "2027-05-20", not as a timestamp.
    const { rows } = await db.query<Row>(sql, values, {
      parsers: { 1082: (text: string) => text },
    });
    return { data: JSON.parse(JSON.stringify(rows)) as Row[], error: null };
  } catch (error) {
    failures.push((error as Error).message);
    return { data: null, error: { message: (error as Error).message } };
  } finally {
    await db.exec("reset role");
  }
}

const value = (v: unknown) =>
  v !== null && typeof v === "object" ? JSON.stringify(v) : v;

function from(table: string) {
  return {
    select(columns: string) {
      const values: unknown[] = [];
      let where = "";
      let tail = "";
      const query = () =>
        run(`select ${columns} from public.${table}${where}${tail}`, values);
      const builder = {
        eq(column: string, v: unknown) {
          values.push(v);
          where = ` where ${column} = $${values.length}`;
          return builder;
        },
        order(column: string, { ascending }: { ascending: boolean }) {
          tail = ` order by ${column} ${ascending ? "asc" : "desc"}`;
          return builder;
        },
        limit(n: number) {
          tail += ` limit ${n}`;
          return query();
        },
        async maybeSingle() {
          const { data, error } = await query();
          return { data: data?.[0] ?? null, error };
        },
      };
      return builder;
    },
    upsert(
      input: Row | Row[],
      options: { onConflict: string; ignoreDuplicates?: boolean },
    ) {
      const rows = Array.isArray(input) ? input : [input];
      const columns = Object.keys(rows[0]!);
      const values: unknown[] = [];
      const tuples = rows.map(
        (row) =>
          `(${columns.map((c) => `$${values.push(value(row[c]))}`).join(", ")})`,
      );
      const action = options.ignoreDuplicates
        ? "nothing"
        : `update set ${columns.map((c) => `${c} = excluded.${c}`).join(", ")}`;
      return run(
        `insert into public.${table} (${columns.join(", ")}) values ${tuples.join(", ")}
         on conflict (${options.onConflict}) do ${action}`,
        values,
      );
    },
  };
}
const supabase = { from } as unknown as SupabaseClient;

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
      as $$ select '{"aal":"aal1"}'::jsonb $$;
    grant usage on schema auth, public to anon, authenticated;
    grant execute on function auth.uid() to anon, authenticated;
    alter default privileges in schema public grant all on tables to anon, authenticated;
    alter default privileges in schema public grant execute on functions to anon, authenticated;
    insert into auth.users values ('${STUDENT}');
  `);
  for (const name of readdirSync(folder)
    .filter((file) => file.endsWith(".sql"))
    .sort()) {
    await db.exec(readFileSync(join(folder, name), "utf8"));
  }
}, 120_000);

afterAll(async () => {
  vi.unstubAllGlobals();
  await db?.close();
});

async function syncAll() {
  await syncSheets(supabase, STUDENT);
  await syncStudyProfile(supabase, STUDENT);
  await syncProfile(supabase, STUDENT);
  await syncNotebook(supabase, STUDENT);
}

describe("one student, two browsers", () => {
  it("carries sheets, study profile, exam date and notebook across", async () => {
    const at = Date.now() - 1000;
    const first = stubBrowser();
    first.set(
      SHEETS_KEY,
      JSON.stringify([{ at, score: 3, total: 4, weakest: "Verbal" }]),
    );
    first.set(
      STUDY_PROFILE_KEY,
      JSON.stringify({ program: null, dailyMinutes: 30, at }),
    );
    first.set("cmat-exam-date", "2027-05-20");
    first.set("cmat-exam-date-at", String(at));
    first.set(
      MISTAKES_KEY,
      JSON.stringify([
        {
          id: "q1",
          category: "Verbal",
          misses: 1,
          step: 0,
          dueAt: at,
          seen: at,
        },
      ]),
    );
    await syncAll();
    expect(failures).toEqual([]);

    const second = stubBrowser();
    await syncAll();
    expect(failures).toEqual([]);
    expect(JSON.parse(second.get(SHEETS_KEY) ?? "[]")).toMatchObject([
      { at, score: 3, total: 4 },
    ]);
    expect(JSON.parse(second.get(STUDY_PROFILE_KEY) ?? "{}")).toMatchObject({
      dailyMinutes: 30,
    });
    expect(second.get("cmat-exam-date")).toBe("2027-05-20");
    expect(parseNotebook(second.get(MISTAKES_KEY) ?? null)).toMatchObject([
      { id: "q1", misses: 1 },
    ]);
    // A second round changes nothing and fails nothing.
    await syncAll();
    expect(failures).toEqual([]);
  });
});
