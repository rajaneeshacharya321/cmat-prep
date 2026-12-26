// @vitest-environment node
// supabase/checks/setup-check.sql must name every migration and tell an empty
// database from a migrated one (T-197 box I).
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { PGlite } from "@electric-sql/pglite";
import { describe, expect, it } from "vitest";

const root = fileURLToPath(new URL("../../../supabase/", import.meta.url));
const migrations = readdirSync(join(root, "migrations"))
  .filter((name) => name.endsWith(".sql"))
  .sort();
const check = readFileSync(join(root, "checks", "setup-check.sql"), "utf8");
// It changes default rights only, and PGlite does not record them in
// pg_default_acl, so its row cannot turn true here (checked on the real
// database, docs/T-556.md).
const UNCHECKABLE = ["20261220000400_default_privileges"];

type Row = { migration: string; ok: boolean };

async function database() {
  const db = new PGlite();
  await db.exec(`
    create role anon;
    create role authenticated;
    create schema auth;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable
      as $$ select null::uuid $$;
    alter default privileges in schema public grant all on tables to anon, authenticated;
  `);
  return db;
}

describe("setup check", () => {
  it("says false for everything on an empty database", async () => {
    const db = await database();
    const { rows } = await db.query<Row>(check);
    expect(rows.filter((row) => row.ok)).toEqual([]);
    expect(rows.map((row) => row.migration)).toEqual(
      migrations.map((name) => name.replace(/\.sql$/, "")),
    );
    await db.close();
  }, 60_000);

  it("says true for everything once the migrations have run", async () => {
    const db = await database();
    for (const name of migrations) {
      await db.exec(readFileSync(join(root, "migrations", name), "utf8"));
    }
    const { rows } = await db.query<Row>(check);
    expect(
      rows.filter((row) => !row.ok && !UNCHECKABLE.includes(row.migration)),
    ).toEqual([]);
    await db.close();
  }, 60_000);
});
