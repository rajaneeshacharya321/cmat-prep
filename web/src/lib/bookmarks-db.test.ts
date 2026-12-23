// @vitest-environment node
// set_bookmark and list_my_bookmarks (queue task t54) on a real Postgres: the real
// migrations in PGlite, then two students and a signed-out caller. Supabase's auth
// schema and roles are stood in for by a few lines of SQL.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const ALICE = "00000000-0000-0000-0000-00000000000a";
const BOB = "00000000-0000-0000-0000-00000000000b";
const NEWBIE = "00000000-0000-0000-0000-0000000000cc";
const folder = fileURLToPath(
  new URL("../../../supabase/migrations/", import.meta.url),
);
const files = readdirSync(folder)
  .filter((name) => name.endsWith(".sql"))
  .sort();
const migration = files.find((name) => name.endsWith("_bookmarks.sql"))!;

let db: PGlite;

type Saved = { bookmarked: boolean; count: number };
type Page = {
  items: { questionId: string; createdAt: string }[];
  next: string | null;
};

async function call<T>(
  role: "anon" | "authenticated",
  user: string | null,
  sql: string,
  params: unknown[] = [],
): Promise<T> {
  await db.query("select set_config('test.uid', $1, false)", [user ?? ""]);
  await db.exec(`set role ${role}`);
  try {
    const { rows } = await db.query<{ out: T }>(sql, params);
    return rows[0]?.out as T;
  } finally {
    await db.exec("reset role");
  }
}

const mark = (user: string, id: string | null, on: boolean | null) =>
  call<Saved>(
    "authenticated",
    user,
    "select public.set_bookmark($1::text, $2::boolean) as out",
    [id, on],
  );
const list = (user: string, limit: number | null = 50, before?: string) =>
  call<Page>(
    "authenticated",
    user,
    "select public.list_my_bookmarks($1::integer, $2::timestamptz) as out",
    [limit, before ?? null],
  );

async function held(user: string): Promise<number> {
  const { rows } = await db.query<{ n: number }>(
    "select count(*)::int as n from public.bookmarks where user_id = $1",
    [user],
  );
  return rows[0]!.n;
}

// Test 1 and 2 are published, test 3 is not. q-0..q-2 are in test 1, q-3 in test 2,
// q-hidden in the unpublished test 3.
async function seed() {
  await db.exec(`
    truncate public.tests cascade;
    truncate public.bookmarks;
    insert into public.tests (id, slug, title, duration_minutes, marks_per_correct, marks_lost_per_wrong, published)
    values
      ('10000000-0000-0000-0000-000000000001', 'mock-1', 'Mock 1', 90, 1, 0.25, true),
      ('10000000-0000-0000-0000-000000000002', 'mock-2', 'Mock 2', 90, 1, 0.25, true),
      ('10000000-0000-0000-0000-000000000003', 'draft-3', 'Draft 3', 90, 1, 0.25, false);
    insert into public.test_questions (test_id, position, question_id, section, stem, options, kind, unit)
    values
      ('10000000-0000-0000-0000-000000000001', 0, 'q-0', 'Verbal', 'stem 0', '["a","b","c","d"]'::jsonb, 'choice', null),
      ('10000000-0000-0000-0000-000000000001', 1, 'q-1', 'Verbal', 'stem 1', '["a","b","c","d"]'::jsonb, 'choice', null),
      ('10000000-0000-0000-0000-000000000001', 2, 'q-2', 'Quant', 'stem 2', '["a","b","c","d"]'::jsonb, 'choice', null),
      ('10000000-0000-0000-0000-000000000002', 0, 'q-3', 'Quant', 'stem 3', '["a","b","c","d"]'::jsonb, 'choice', null),
      ('10000000-0000-0000-0000-000000000003', 0, 'q-hidden', 'Quant', 'stem h', '["a","b","c","d"]'::jsonb, 'choice', null);
  `);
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
    -- Supabase grants new public tables and functions to these roles; do the
    -- same, so the revokes in the migrations are what is being tested.
    alter default privileges in schema public grant all on tables to anon, authenticated;
    alter default privileges in schema public grant execute on functions to anon, authenticated;
    insert into auth.users values ('${ALICE}'), ('${BOB}'), ('${NEWBIE}');
  `);
  for (const name of files)
    await db.exec(readFileSync(join(folder, name), "utf8"));
}, 60_000);

afterAll(async () => {
  await db?.close();
});

beforeEach(seed);

describe("who may call them", () => {
  it("refuses anon at the door", async () => {
    await expect(
      call("anon", null, "select public.set_bookmark('q-0', true) as out"),
    ).rejects.toThrow(/permission denied/i);
    await expect(
      call("anon", null, "select public.list_my_bookmarks() as out"),
    ).rejects.toThrow(/permission denied/i);
  });

  it("says not_signed_in when the signed-in role has no user", async () => {
    await expect(
      call(
        "authenticated",
        null,
        "select public.set_bookmark('q-0', true) as out",
      ),
    ).rejects.toThrow(/not_signed_in/);
    await expect(
      call("authenticated", null, "select public.list_my_bookmarks() as out"),
    ).rejects.toThrow(/not_signed_in/);
  });

  it("takes no user id, so nobody can be named", async () => {
    await expect(
      call(
        "authenticated",
        ALICE,
        `select public.set_bookmark('${BOB}', 'q-0', true) as out`,
      ),
    ).rejects.toThrow(/does not exist/i);
    await expect(
      call(
        "authenticated",
        ALICE,
        `select public.list_my_bookmarks(10, now(), '${BOB}') as out`,
      ),
    ).rejects.toThrow(/does not exist/i);
  });

  it("keeps the table closed to the browser roles", async () => {
    await mark(ALICE, "q-0", true);
    for (const role of ["anon", "authenticated"] as const) {
      await expect(
        call(role, ALICE, "select count(*)::int as out from public.bookmarks"),
      ).rejects.toThrow(/permission denied/i);
      await expect(
        call(
          role,
          ALICE,
          `insert into public.bookmarks (user_id, question_id) values ('${ALICE}', 'q-1')`,
        ),
      ).rejects.toThrow(/permission denied/i);
      await expect(
        call(role, ALICE, "delete from public.bookmarks"),
      ).rejects.toThrow(/permission denied/i);
    }
    expect(await held(ALICE)).toBe(1);
  });
});

describe("set_bookmark", () => {
  it("saves a question and says where it stands", async () => {
    expect(await mark(ALICE, "q-0", true)).toEqual({
      bookmarked: true,
      count: 1,
    });
    expect(await mark(ALICE, "q-3", true)).toEqual({
      bookmarked: true,
      count: 2,
    });
    expect(await held(ALICE)).toBe(2);
  });

  it("is idempotent: saving twice keeps one row", async () => {
    await mark(ALICE, "q-0", true);
    expect(await mark(ALICE, "q-0", true)).toEqual({
      bookmarked: true,
      count: 1,
    });
    expect(await held(ALICE)).toBe(1);
  });

  it("removes a bookmark, and removing one that is not there is no error", async () => {
    await mark(ALICE, "q-0", true);
    await mark(ALICE, "q-1", true);
    expect(await mark(ALICE, "q-0", false)).toEqual({
      bookmarked: false,
      count: 1,
    });
    expect(await mark(ALICE, "q-0", false)).toEqual({
      bookmarked: false,
      count: 1,
    });
    expect(await mark(ALICE, "q-never-saved", false)).toEqual({
      bookmarked: false,
      count: 1,
    });
  });

  it("refuses a question that is in no published test, and says the same for both", async () => {
    const unknown = mark(ALICE, "q-no-such", true);
    const hidden = mark(ALICE, "q-hidden", true);
    await expect(unknown).rejects.toThrow(/bad_input/);
    await expect(hidden).rejects.toThrow(/bad_input/);
    expect(await held(ALICE)).toBe(0);
  });

  it("lets a student remove a bookmark whose test was unpublished since", async () => {
    await mark(ALICE, "q-0", true);
    await db.exec(
      "update public.tests set published = false where slug = 'mock-1'",
    );
    expect(await mark(ALICE, "q-0", false)).toEqual({
      bookmarked: false,
      count: 0,
    });
    // saving it again is refused now
    await expect(mark(ALICE, "q-0", true)).rejects.toThrow(/bad_input/);
  });

  it("refuses a missing, empty or over-long id and a null switch", async () => {
    for (const id of [null, "", "x".repeat(81)]) {
      await expect(mark(ALICE, id, true)).rejects.toThrow(/bad_input/);
      await expect(mark(ALICE, id, false)).rejects.toThrow(/bad_input/);
    }
    await expect(mark(ALICE, "q-0", null)).rejects.toThrow(/bad_input/);
    expect(await held(ALICE)).toBe(0);
  });

  it("works on the caller's rows only", async () => {
    await mark(ALICE, "q-0", true);
    expect(await mark(BOB, "q-0", true)).toEqual({
      bookmarked: true,
      count: 1,
    });
    // Bob removing it does not touch Alice's
    await mark(BOB, "q-0", false);
    expect(await held(ALICE)).toBe(1);
    expect(await held(BOB)).toBe(0);
  });
});

describe("the cap of 500", () => {
  beforeEach(async () => {
    // 500 filler rows put in directly (question_id has no foreign key)
    await db.exec(`
      insert into public.bookmarks (user_id, question_id, created_at)
      select '${ALICE}', 'filler-' || n, now() - make_interval(secs => n)
      from generate_series(1, 500) n;
    `);
  });

  it("refuses the 501st with limit_reached and saves nothing", async () => {
    await expect(mark(ALICE, "q-0", true)).rejects.toThrow(/limit_reached/);
    expect(await held(ALICE)).toBe(500);
  });

  it("is no error to save one that is already held, even at the cap", async () => {
    await db.exec(
      `insert into public.bookmarks (user_id, question_id) values ('${ALICE}', 'q-1');
       delete from public.bookmarks where user_id = '${ALICE}' and question_id = 'filler-1'`,
    );
    expect(await mark(ALICE, "q-1", true)).toEqual({
      bookmarked: true,
      count: 500,
    });
  });

  it("frees a place when one is removed", async () => {
    await mark(ALICE, "filler-1", false);
    expect(await mark(ALICE, "q-0", true)).toEqual({
      bookmarked: true,
      count: 500,
    });
    await expect(mark(ALICE, "q-1", true)).rejects.toThrow(/limit_reached/);
  });

  it("counts per student: Bob is not held back by Alice's 500", async () => {
    expect(await mark(BOB, "q-0", true)).toEqual({
      bookmarked: true,
      count: 1,
    });
  });
});

describe("list_my_bookmarks", () => {
  // Alice holds four, saved at known moments; Bob holds one.
  beforeEach(async () => {
    await db.exec(`
      insert into public.bookmarks (user_id, question_id, created_at) values
        ('${ALICE}', 'q-0', '2026-12-10 10:00:00.111111+00'),
        ('${ALICE}', 'q-1', '2026-12-10 11:00:00.222222+00'),
        ('${ALICE}', 'q-2', '2026-12-10 12:00:00.333333+00'),
        ('${ALICE}', 'q-3', '2026-12-10 13:00:00.444444+00'),
        ('${BOB}', 'q-0', '2026-12-10 14:00:00+00');
    `);
  });

  it("lists the caller's own, newest first, with only the two fields", async () => {
    const page = await list(ALICE);
    expect(page.items.map((i) => i.questionId)).toEqual([
      "q-3",
      "q-2",
      "q-1",
      "q-0",
    ]);
    expect(page.next).toBeNull();
    for (const item of page.items) {
      expect(Object.keys(item).sort()).toEqual(["createdAt", "questionId"]);
    }
    expect(Object.keys(page).sort()).toEqual(["items", "next"]);
    expect((await list(BOB)).items.map((i) => i.questionId)).toEqual(["q-0"]);
  });

  it("pages with the cursor and loses nothing", async () => {
    const first = await list(ALICE, 3);
    expect(first.items.map((i) => i.questionId)).toEqual(["q-3", "q-2", "q-1"]);
    expect(first.next).toBe("2026-12-10T11:00:00.222222Z");
    const second = await list(ALICE, 3, first.next!);
    expect(second.items.map((i) => i.questionId)).toEqual(["q-0"]);
    expect(second.next).toBeNull();
  });

  it("says there is no next page when the last page is exactly full", async () => {
    const page = await list(ALICE, 4);
    expect(page.items).toHaveLength(4);
    expect(page.next).toBeNull();
  });

  it("returns an empty list for a student with none", async () => {
    expect(await list(NEWBIE)).toEqual({ items: [], next: null });
  });

  it("works with no arguments (limit 50)", async () => {
    const page = await call<Page>(
      "authenticated",
      ALICE,
      "select public.list_my_bookmarks() as out",
    );
    expect(page.items).toHaveLength(4);
  });

  it("refuses a limit under 1, over 100 or null", async () => {
    for (const limit of [0, -1, 101, null]) {
      await expect(list(ALICE, limit)).rejects.toThrow(/bad_input/);
    }
    expect((await list(ALICE, 100)).items).toHaveLength(4);
    expect((await list(ALICE, 1)).items).toHaveLength(1);
  });

  it("shows a save made through set_bookmark, and not one removed", async () => {
    await mark(NEWBIE, "q-0", true);
    await mark(NEWBIE, "q-1", true);
    await mark(NEWBIE, "q-0", false);
    expect((await list(NEWBIE)).items.map((i) => i.questionId)).toEqual([
      "q-1",
    ]);
  });
});

describe("housekeeping", () => {
  it("runs the migration a second time without harm", async () => {
    await mark(ALICE, "q-0", true);
    await db.exec(readFileSync(join(folder, migration), "utf8"));
    expect(await held(ALICE)).toBe(1);
    expect(await mark(ALICE, "q-1", true)).toEqual({
      bookmarked: true,
      count: 2,
    });
  });

  it("goes with the account: deleting the user deletes their bookmarks", async () => {
    await mark(NEWBIE, "q-0", true);
    await mark(BOB, "q-0", true);
    await db.exec(`delete from auth.users where id = '${NEWBIE}'`);
    expect(await held(NEWBIE)).toBe(0);
    expect(await held(BOB)).toBe(1);
    await db.exec(`insert into auth.users values ('${NEWBIE}')`);
  });
});
