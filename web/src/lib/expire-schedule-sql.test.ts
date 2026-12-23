// @vitest-environment node
// The optional pg_cron file supabase/optional/schedule-expire-attempts.sql (queue task
// t46) against PGlite, with a small stand-in for pg_cron's cron.schedule. PGlite has no
// pg_cron, so the one line that installs the extension is checked as text and left out
// of the run. The rest runs for real, including the job's own command.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const ALICE = "00000000-0000-0000-0000-00000000000a";
const TEST = "10000000-0000-0000-0000-000000000001";
const migrations = fileURLToPath(
  new URL("../../../supabase/migrations/", import.meta.url),
);
const optionalFile = fileURLToPath(
  new URL(
    "../../../supabase/optional/schedule-expire-attempts.sql",
    import.meta.url,
  ),
);
const text = readFileSync(optionalFile, "utf8");
const EXTENSION_LINE = /^create extension if not exists pg_cron;[ \t]*$/m;

let db: PGlite;

// pg_cron's rule: scheduling a job under a name that exists replaces that job.
const CRON_STUB = `
  create schema cron;
  create table cron.job (
    jobid bigserial primary key,
    jobname text unique,
    schedule text not null,
    command text not null
  );
  create function cron.schedule(job_name text, schedule text, command text)
  returns bigint language sql as $$
    insert into cron.job (jobname, schedule, command) values (job_name, schedule, command)
    on conflict (jobname) do update set schedule = excluded.schedule, command = excluded.command
    returning jobid
  $$;
`;

const runFile = () => db.exec(text.replace(EXTENSION_LINE, ""));
const jobs = async () =>
  (
    await db.query<{ jobname: string; schedule: string; command: string }>(
      "select jobname, schedule, command from cron.job order by jobid",
    )
  ).rows;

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
    insert into auth.users values ('${ALICE}');
  `);
  for (const name of readdirSync(migrations)
    .filter((f) => f.endsWith(".sql"))
    .sort())
    await db.exec(readFileSync(join(migrations, name), "utf8"));
  await db.exec(CRON_STUB);
}, 60_000);

afterAll(async () => {
  await db?.close();
});

describe("supabase/optional/schedule-expire-attempts.sql", () => {
  it("is not in the migrations folder, where every test would replay it", () => {
    expect(readdirSync(migrations)).not.toContain(
      "schedule-expire-attempts.sql",
    );
  });

  it("switches pg_cron on first, if it is not on yet", () => {
    expect(EXTENSION_LINE.test(text)).toBe(true);
  });

  it("schedules one job every ten minutes under a fixed name", async () => {
    await runFile();
    expect(await jobs()).toEqual([
      {
        jobname: "expire-overdue-attempts",
        schedule: "*/10 * * * *",
        command: "select public.expire_overdue_attempts()",
      },
    ]);
  });

  it("can be run a second time and still leaves one job", async () => {
    await runFile();
    await runFile();
    expect(await jobs()).toHaveLength(1);
  });

  it("names the stop and look commands in its comments", () => {
    expect(text).toContain(
      "select cron.unschedule('expire-overdue-attempts');",
    );
    expect(text).toContain("cron.job_run_details");
  });

  it("holds no key, password or address", () => {
    expect(text).not.toMatch(/service_role|secret|password|https?:\/\//i);
  });

  it("schedules a command that really closes an abandoned attempt", async () => {
    await db.exec(`
      truncate public.tests cascade;
      insert into public.tests values ('${TEST}', 'mock-1', 'Mock 1', 90, 1, 0.25, true);
      insert into public.test_questions
        select '${TEST}', n, 'QA-' || n, 'verbal', 'stem ' || n, '["a","b","c","d"]'
        from generate_series(0, 1) n;
      insert into public.answer_keys select '${TEST}', n, n, null from generate_series(0, 1) n;
      insert into public.attempts (user_id, test_id, ends_at, marks_per_correct, marks_lost_per_wrong)
        values ('${ALICE}', '${TEST}', now() - interval '1 hour', 1, 0.25);
    `);
    const job = (await jobs())[0];
    const { rows } = await db.query<{ n: number }>(
      job?.command.replace(
        /^select public\.(\w+)\(\)$/,
        "select public.$1() as n",
      ) ?? "select 1/0",
    );
    expect(rows[0]?.n).toBe(1);
    const left = await db.query<{ status: string }>(
      "select status from public.attempts",
    );
    expect(left.rows).toEqual([{ status: "expired" }]);
  });
});
