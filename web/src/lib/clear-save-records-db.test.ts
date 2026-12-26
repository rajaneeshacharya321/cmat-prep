// @vitest-environment node
// Old save records are cleared by the expiry job, on a real Postgres (PGlite).
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const USER = "00000000-0000-0000-0000-00000000000a";
const TEST = "10000000-0000-0000-0000-000000000001";
const folder = fileURLToPath(
  new URL("../../../supabase/migrations/", import.meta.url),
);
let db: PGlite;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon;
    create role authenticated;
    create schema auth;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable
      as $$ select null::uuid $$;
    insert into auth.users values ('${USER}');
  `);
  for (const file of readdirSync(folder).sort()) {
    if (file.endsWith(".sql")) {
      await db.exec(readFileSync(join(folder, file), "utf8"));
    }
  }
}, 60_000);

afterAll(() => db.close());

describe("save records", () => {
  it("are cleared three days after a test ends, not before", async () => {
    await db.exec(`
      insert into public.tests (id, slug, title, duration_minutes, marks_per_correct)
        values ('${TEST}', 't', 'T', 90, 1);
      insert into public.attempts (user_id, test_id, status, ends_at, submitted_at, marks_per_correct, marks_lost_per_wrong)
        values
          ('${USER}', '${TEST}', 'submitted', now(), now() - interval '4 days', 1, 0),
          ('${USER}', '${TEST}', 'submitted', now(), now() - interval '2 days', 1, 0);
      insert into public.attempt_answer_operations
        (attempt_id, operation_id, position, client_id, client_seq, accepted_revision, flagged)
        select id, gen_random_uuid(), 0, gen_random_uuid(), 1, 1, false
        from public.attempts;
    `);
    await db.query("select public.expire_overdue_attempts()");
    const { rows } = await db.query<{ recent: boolean }>(`
      select a.submitted_at > now() - interval '3 days' as recent
      from public.attempt_answer_operations o
      join public.attempts a on a.id = o.attempt_id
    `);
    expect(rows).toEqual([{ recent: true }]);
  });
});
