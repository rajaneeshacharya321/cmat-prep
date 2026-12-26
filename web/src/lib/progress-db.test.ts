// @vitest-environment node
// my_section_progress (t234) on a real Postgres: the real migrations in PGlite
// and finished attempts with known section counts.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { getProgress } from "./progress-api";
import type { ProgressSection } from "./progress-contract";

const ALICE = "00000000-0000-0000-0000-00000000000a";
const BOB = "00000000-0000-0000-0000-00000000000b";
const TEST = "10000000-0000-0000-0000-000000000001";
const folder = fileURLToPath(
  new URL("../../../supabase/migrations/", import.meta.url),
);
const files = readdirSync(folder)
  .filter((name) => name.endsWith(".sql"))
  .sort();

let db: PGlite;

async function call<T>(
  role: "anon" | "authenticated",
  user: string | null,
  sql: string,
): Promise<T> {
  await db.query("select set_config('test.uid', $1, false)", [user ?? ""]);
  await db.exec(`set role ${role}`);
  try {
    const { rows } = await db.query<{ out: T }>(sql);
    return rows[0]?.out as T;
  } finally {
    await db.exec("reset role");
  }
}

async function progress(user: string) {
  const value = await call<{ attempts: number; sections: ProgressSection[] }>(
    "authenticated",
    user,
    "select public.my_section_progress() as out",
  );
  return value;
}

// Attempt n of Alice ends on day n: 2 verbal questions with n <= 2 right, and
// in the first attempt only, 1 logic question left blank.
async function finished(n: number) {
  const right = n <= 2 ? 2 : 0;
  const sections: Record<string, object> = {
    verbal: { total: 2, correct: right, wrong: 2 - right, blank: 0 },
  };
  if (n === 1) {
    sections.logic = { total: 1, correct: 0, wrong: 0, blank: 1 };
  }
  await db.query(
    `insert into public.attempts
       (user_id, test_id, status, ends_at, submitted_at, marks_per_correct, marks_lost_per_wrong, sections)
     values ($1, $2, 'submitted', $3, $3, 1, 0.25, $4::jsonb)`,
    [ALICE, TEST, `2026-12-0${n}T10:00:00Z`, JSON.stringify(sections)],
  );
}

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
  for (const file of files) {
    await db.exec(readFileSync(join(folder, file), "utf8"));
  }
}, 60_000);

beforeEach(async () => {
  await db.exec(`
    truncate public.tests cascade;
    insert into public.tests (id, slug, title, duration_minutes, marks_per_correct, marks_lost_per_wrong, published)
      values ('${TEST}', 'one', 'One', 90, 1, 0.25, true);
  `);
});
afterAll(() => db.close());

describe("my_section_progress", () => {
  it("is empty before any finished test", async () => {
    expect(await progress(ALICE)).toEqual({ attempts: 0, sections: [] });
  });

  it("adds up all finished attempts and the latest five", async () => {
    for (let n = 1; n <= 7; n += 1) await finished(n);
    expect(await progress(ALICE)).toEqual({
      attempts: 7,
      sections: [
        {
          section: "logic",
          total: 1,
          correct: 0,
          wrong: 0,
          blank: 1,
          recentTotal: 0,
          recentCorrect: 0,
        },
        {
          section: "verbal",
          total: 14,
          correct: 4,
          wrong: 10,
          blank: 0,
          recentTotal: 10,
          recentCorrect: 0,
        },
      ],
    });
    expect((await progress(BOB)).attempts).toBe(0);
  });

  it("refuses anyone signed out", async () => {
    const sql = "select public.my_section_progress() as out";
    await expect(call("anon", null, sql)).rejects.toThrow(/permission denied/);
    await expect(call("authenticated", null, sql)).rejects.toThrow(
      "not_signed_in",
    );
  });
});

describe("getProgress", () => {
  const request = async (
    sectionData: unknown,
    timingData: unknown,
    error: unknown = null,
    errorName?: string,
  ) =>
    getProgress({
      rpc: async (name: string) => ({
        data: name === "my_section_progress" ? sectionData : timingData,
        error: errorName === name ? error : null,
      }),
    } as unknown as Parameters<typeof getProgress>[0]);
  const ask = async (
    sectionData: unknown,
    timingData: unknown,
    error: unknown = null,
    errorName?: string,
  ) => (await request(sectionData, timingData, error, errorName)).status;

  it("maps faults and keeps a readable answer", async () => {
    const timing = {
      timedQuestions: 0,
      totalSeconds: 0,
      averageSeconds: null,
      sections: [],
    };
    expect(await ask({ attempts: 0, sections: [] }, timing)).toBe(200);
    expect(
      await ask(null, timing, { code: "42501" }, "my_section_progress"),
    ).toBe(401);
    expect(
      await ask(
        { attempts: 0, sections: [] },
        null,
        { code: "42501" },
        "my_section_timing",
      ),
    ).toBe(401);
    expect(
      await ask(null, timing, { message: "boom" }, "my_section_progress"),
    ).toBe(502);
    expect(await ask({ attempts: -1, sections: [] }, timing)).toBe(502);
    expect(
      await ask({ attempts: 0, sections: [] }, { timedQuestions: -1 }),
    ).toBe(502);
  });

  it("returns validated section accuracy and timing together", async () => {
    const timing = {
      timedQuestions: 2,
      totalSeconds: 90,
      averageSeconds: 45,
      sections: [
        {
          section: "Verbal Ability",
          timedQuestions: 2,
          totalSeconds: 90,
          averageSeconds: 45,
        },
      ],
    };
    await expect(
      request(
        {
          attempts: 1,
          sections: [
            {
              section: "Verbal Ability",
              total: 2,
              correct: 1,
              wrong: 1,
              blank: 0,
              recentTotal: 2,
              recentCorrect: 1,
            },
          ],
        },
        timing,
      ),
    ).resolves.toMatchObject({
      status: 200,
      body: { attempts: 1, timing },
    });
  });
});
