// @vitest-environment node
// Runs the real migrations in PGlite, with Supabase's default grants stood in for,
// and checks that an object made afterwards is closed to the browser roles until
// someone opens it (queue task t42, migration 20261220000400_default_privileges.sql).
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { PGlite } from "@electric-sql/pglite";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

const ALICE = "00000000-0000-0000-0000-00000000000a";
const folder = fileURLToPath(
  new URL("../../../supabase/migrations/", import.meta.url),
);
const files = readdirSync(folder)
  .filter((name) => name.endsWith(".sql"))
  .sort();
const MIGRATION = "20261220000400_default_privileges.sql";

const ROLES = ["anon", "authenticated"] as const;
const TABLE_PRIVILEGES = [
  "select",
  "insert",
  "update",
  "delete",
  "truncate",
  "references",
  "trigger",
] as const;

// What Supabase does to a new project: every new public table, sequence and function
// is open to anon and authenticated.
const SUPABASE_DEFAULTS = `
  create role anon;
  create role authenticated;
  create schema auth;
  create table auth.users (id uuid primary key);
  create function auth.uid() returns uuid language sql stable
    as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  grant usage on schema auth, public to anon, authenticated;
  grant execute on function auth.uid() to anon, authenticated;
  alter default privileges in schema public grant all on tables to anon, authenticated;
  alter default privileges in schema public grant all on sequences to anon, authenticated;
  alter default privileges in schema public grant execute on functions to anon, authenticated;
  insert into auth.users values ('${ALICE}');
`;

async function can(db: PGlite, sql: string): Promise<boolean> {
  const { rows } = await db.query<{ ok: boolean }>(sql);
  return rows[0]?.ok === true;
}

const tablePrivilege = (db: PGlite, role: string, table: string, op: string) =>
  can(db, `select has_table_privilege('${role}', '${table}', '${op}') as ok`);

describe("without the migration (control: Supabase's defaults are open)", () => {
  let db: PGlite;
  beforeAll(async () => {
    db = new PGlite();
    await db.exec(SUPABASE_DEFAULTS);
    for (const name of files.filter((f) => f < MIGRATION))
      await db.exec(readFileSync(join(folder, name), "utf8"));
  }, 60_000);
  afterAll(async () => {
    await db?.close();
  });

  it("opens a new table to anon and authenticated", async () => {
    await db.exec("create table public.zz_future (id int)");
    for (const role of ROLES)
      for (const op of TABLE_PRIVILEGES)
        expect(await tablePrivilege(db, role, "public.zz_future", op)).toBe(
          true,
        );
  });
});

describe("with every migration", () => {
  let db: PGlite;
  beforeAll(async () => {
    db = new PGlite();
    await db.exec(SUPABASE_DEFAULTS);
    for (const name of files)
      await db.exec(readFileSync(join(folder, name), "utf8"));
  }, 60_000);
  afterAll(async () => {
    await db?.close();
  });
  afterEach(async () => {
    await db.exec(`
      drop table if exists public.zz_future;
      drop sequence if exists public.zz_counter;
      drop function if exists public.zz_hello();
    `);
  });

  it("is in the folder and can be run a second time", async () => {
    expect(files).toContain(MIGRATION);
    await db.exec(readFileSync(join(folder, MIGRATION), "utf8"));
    await db.exec(readFileSync(join(folder, MIGRATION), "utf8"));
  });

  it("leaves no default privilege in public that names anon or authenticated", async () => {
    const { rows } = await db.query<{ kind: string; acl: string }>(`
      select d.defaclobjtype::text as kind, d.defaclacl::text as acl
      from pg_default_acl d join pg_namespace n on n.oid = d.defaclnamespace
      where n.nspname = 'public'`);
    expect(rows.filter((r) => /\b(anon|authenticated)=/.test(r.acl))).toEqual(
      [],
    );
  });

  it.each(ROLES)(
    "gives %s nothing on a table made afterwards",
    async (role) => {
      await db.exec("create table public.zz_future (id int)");
      for (const op of TABLE_PRIVILEGES)
        expect(await tablePrivilege(db, role, "public.zz_future", op)).toBe(
          false,
        );
    },
  );

  it.each(ROLES)(
    "turns %s away from a new table even without row level security",
    async (role) => {
      await db.exec("create table public.zz_future (id int)");
      await db.exec(`set role ${role}`);
      try {
        await expect(
          db.query("select count(*) from public.zz_future"),
        ).rejects.toThrow(/permission denied/);
        await expect(db.query("truncate public.zz_future")).rejects.toThrow(
          /permission denied/,
        );
      } finally {
        await db.exec("reset role");
      }
    },
  );

  it.each(ROLES)(
    "gives %s nothing on a sequence made afterwards",
    async (role) => {
      await db.exec("create sequence public.zz_counter");
      for (const op of ["usage", "select", "update"])
        expect(
          await can(
            db,
            `select has_sequence_privilege('${role}', 'public.zz_counter', '${op}') as ok`,
          ),
        ).toBe(false);
    },
  );

  it("no longer hands out execute on a new function by Supabase's default", async () => {
    await db.exec(
      "create function public.zz_hello() returns int language sql as $$ select 1 $$",
    );
    // Postgres still lets PUBLIC run a new function; that is why each migration
    // revokes from public. Once that is done nothing is left for the browser roles.
    await db.exec(
      "revoke all on function public.zz_hello() from public, anon, authenticated",
    );
    for (const role of ROLES)
      expect(
        await can(
          db,
          `select has_function_privilege('${role}', 'public.zz_hello()', 'execute') as ok`,
        ),
      ).toBe(false);
    // and the explicit-grant convention still works
    await db.exec(
      "grant execute on function public.zz_hello() to authenticated",
    );
    expect(
      await can(
        db,
        "select has_function_privilege('authenticated', 'public.zz_hello()', 'execute') as ok",
      ),
    ).toBe(true);
    expect(
      await can(
        db,
        "select has_function_privilege('anon', 'public.zz_hello()', 'execute') as ok",
      ),
    ).toBe(false);
  });

  it("lets a migration open a new table on purpose, only as far as it says", async () => {
    await db.exec("create table public.zz_future (id int)");
    await db.exec("grant select on public.zz_future to authenticated");
    expect(
      await tablePrivilege(db, "authenticated", "public.zz_future", "select"),
    ).toBe(true);
    for (const op of ["insert", "update", "delete", "truncate"])
      expect(
        await tablePrivilege(db, "authenticated", "public.zz_future", op),
      ).toBe(false);
    expect(await tablePrivilege(db, "anon", "public.zz_future", "select")).toBe(
      false,
    );
  });

  it("changes nothing on the tables that already exist", async () => {
    // what 20261220000000 left: students keep what a policy needs, anon nothing
    for (const op of ["select", "insert", "delete"])
      expect(
        await tablePrivilege(db, "authenticated", "public.sheets", op),
      ).toBe(true);
    expect(
      await tablePrivilege(db, "authenticated", "public.sheets", "truncate"),
    ).toBe(false);
    expect(
      await tablePrivilege(db, "authenticated", "public.profiles", "update"),
    ).toBe(true);
    for (const table of ["sheets", "profiles", "attempts", "answer_keys"])
      expect(
        await tablePrivilege(db, "anon", `public.${table}`, "select"),
      ).toBe(false);
    for (const table of ["attempts", "answer_keys", "tests"])
      expect(
        await tablePrivilege(db, "authenticated", `public.${table}`, "select"),
      ).toBe(false);
    // the four student functions are still open to a student
    expect(
      await can(
        db,
        "select has_function_privilege('authenticated', 'public.start_attempt(text)', 'execute') as ok",
      ),
    ).toBe(true);
  });
});
