// @vitest-environment node
// The real project has some of the migrations applied and nobody is sure which.
// So the one pasted file (tools/combine-migrations.mjs) must work wherever the
// database stopped: after any one of them, not only on an empty or full one.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { PGlite } from "@electric-sql/pglite";
import { describe, expect, it } from "vitest";

const root = fileURLToPath(new URL("../../../supabase/", import.meta.url));
const migrations = readdirSync(join(root, "migrations"))
  .filter((name) => name.endsWith(".sql"))
  .sort();
const sql = migrations.map((name) =>
  readFileSync(join(root, "migrations", name), "utf8"),
);
const bundle = sql.join("\n");
const check = readFileSync(join(root, "checks/setup-check.sql"), "utf8");

// What a fresh Supabase project already has, as far as the migrations care.
const SUPABASE = `
  create role anon;
  create role authenticated;
  create schema auth;
  create table auth.users (id uuid primary key);
  create function auth.uid() returns uuid language sql stable
    as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  grant usage on schema auth, public to anon, authenticated;
  grant execute on function auth.uid() to anon, authenticated;
`;

describe("the pasted file on a half-migrated database", () => {
  it("completes it from every stopping point", async () => {
    const base = new PGlite();
    const failures: string[] = [];
    try {
      await base.exec(SUPABASE);
      // The last stopping point is the full set: rerun-all-db.test.ts has it.
      for (let applied = 0; applied < migrations.length - 1; applied++) {
        await base.exec(sql[applied]);
        const copy = (await base.clone()) as PGlite;
        try {
          await copy.exec(bundle);
          const { rows } = await copy.query<{ migration: string; ok: boolean }>(
            check,
          );
          // PGlite does not model ALTER DEFAULT PRIVILEGES in pg_default_acl;
          // that predicate is verified separately against the live Supabase project.
          const missing = rows.filter(
            (row) =>
              !row.ok && row.migration !== "20261220000400_default_privileges",
          );
          if (missing.length > 0) {
            failures.push(
              `after ${migrations[applied]}: missing ${missing.map((row) => row.migration).join(", ")}`,
            );
          }
        } catch (error) {
          failures.push(
            `after ${migrations[applied]}: ${(error as Error).message}`,
          );
        } finally {
          await copy.close();
        }
      }
    } finally {
      await base.close();
    }
    expect(failures).toEqual([]);
  }, 300_000);

  it("completes the exact partial migration set observed on production", async () => {
    const db = new PGlite();
    const alreadyApplied = [
      "20261215000000_sheets.sql",
      "20261215000100_profiles.sql",
      "20261216000000_attempts.sql",
      "20261220000000_close_browser_privileges.sql",
      "20261220000200_expire_overdue_attempts.sql",
      "20261220000300_list_my_attempts.sql",
      "20261220000400_default_privileges.sql",
    ];

    try {
      await db.exec(SUPABASE);
      for (const name of alreadyApplied) {
        await db.exec(readFileSync(join(root, "migrations", name), "utf8"));
      }

      await db.exec(bundle);
      const { rows } = await db.query<{ migration: string; ok: boolean }>(
        check,
      );
      expect(
        rows.filter(
          (row) =>
            !row.ok && row.migration !== "20261220000400_default_privileges",
        ),
      ).toEqual([]);
    } finally {
      await db.close();
    }
  }, 300_000);
});
