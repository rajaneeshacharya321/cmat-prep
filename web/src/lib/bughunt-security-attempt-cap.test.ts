// @vitest-environment node
// A signed-in student calling start_attempt directly could make attempts without
// end (T-170). Runs the real migrations in PGlite.
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { PGlite } from "@electric-sql/pglite";
import type { SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { startAttempt } from "./attempts-api";

const ALICE = "00000000-0000-0000-0000-00000000000a";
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
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    grant usage on schema auth to anon, authenticated;
    insert into auth.users values ('${ALICE}');
  `);
  for (const file of readdirSync(folder).sort()) {
    if (file.endsWith(".sql"))
      await db.exec(readFileSync(folder + file, "utf8"));
  }
  await db.exec(`
    insert into public.tests (slug, title, duration_minutes, marks_per_correct, published)
      values ('t', 'T', 60, 1, true);
  `);
  await db.query("select set_config('test.uid', $1, false)", [ALICE]);
}, 60_000);

afterAll(async () => {
  await db.close();
});

const start = () => db.query("select public.start_attempt('t')");
const finishAll = () =>
  db.exec("update public.attempts set status = 'submitted'");

describe("attempt cap", () => {
  it("stops the 51st new attempt in a day, not the one in progress", async () => {
    for (let i = 0; i < 49; i += 1) {
      await start();
      await finishAll();
    }
    await start(); // the 50th, left open
    await expect(start()).resolves.toBeDefined();
    await finishAll();
    await expect(start()).rejects.toThrow("too_many_attempts");
  });

  it("allows more once a day has passed", async () => {
    await db.exec(
      "update public.attempts set started_at = now() - interval '25 hours'",
    );
    await expect(start()).resolves.toBeDefined();
  });

  it("reaches the browser as 429", async () => {
    const client = {
      rpc: async () => ({
        data: null,
        error: { message: "too_many_attempts", code: "23514" },
      }),
    } as unknown as SupabaseClient;
    expect(await startAttempt(client, "t")).toEqual({
      status: 429,
      body: { error: "too_many_attempts" },
    });
  });
});
