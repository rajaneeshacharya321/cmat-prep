// @vitest-environment node
// A guard for new tables: whatever is tied to a sign-in must be in the
// download, in "delete my data" and go away with the account. Read from the
// real schema, so a new migration cannot be missed by a hand-written list.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

// A role the owner grants, not something the student wrote or did.
const NOT_STUDY_DATA = ["editors"];

const folder = fileURLToPath(
  new URL("../../../supabase/migrations/", import.meta.url),
);

let db: PGlite;
let tables: { name: string; cascades: boolean }[];

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon;
    create role authenticated;
    create schema auth;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable
      as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  `);
  for (const name of readdirSync(folder).sort()) {
    if (name.endsWith(".sql")) {
      await db.exec(readFileSync(join(folder, name), "utf8"));
    }
  }
  const { rows } = await db.query<{ name: string; cascades: boolean }>(`
    select c.relname as name, bool_and(k.confdeltype = 'c') as cascades
      from pg_constraint k join pg_class c on c.oid = k.conrelid
     where k.contype = 'f' and k.confrelid = 'auth.users'::regclass
       and c.relnamespace = 'public'::regnamespace
     group by c.relname order by c.relname`);
  tables = rows;
}, 60_000);

afterAll(async () => {
  await db?.close();
});

async function source(fn: string): Promise<string> {
  const { rows } = await db.query<{ text: string }>(
    `select pg_get_functiondef(('public.' || $1 || '()')::regprocedure) as text`,
    [fn],
  );
  return rows[0]!.text;
}

const missingFrom = async (fn: string) => {
  const text = await source(fn);
  return tables
    .map((t) => t.name)
    .filter((name) => !NOT_STUDY_DATA.includes(name))
    .filter((name) => !new RegExp(`public\\.${name}\\b`).test(text));
};

describe("every table tied to a sign-in", () => {
  it("is found", () => {
    expect(tables.map((t) => t.name)).toContain("sheets");
    expect(tables.length).toBeGreaterThan(5);
  });

  it("goes when the account is closed", () => {
    expect(tables.filter((t) => !t.cascades)).toEqual([]);
  });

  it("is in the download", async () => {
    expect(await missingFrom("export_my_data")).toEqual([]);
  });

  it("is in delete my data", async () => {
    expect(await missingFrom("delete_my_data")).toEqual([]);
  });
});
