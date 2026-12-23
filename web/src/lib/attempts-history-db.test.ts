// @vitest-environment node
// list_my_attempts (queue task t40) on a real Postgres: the real migrations in
// PGlite, then a student, a stranger and a signed-out caller. Supabase's auth
// schema and roles are stood in for by a few lines of SQL.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const ALICE = "00000000-0000-0000-0000-00000000000a";
const BOB = "00000000-0000-0000-0000-00000000000b";
const folder = fileURLToPath(
  new URL("../../../supabase/migrations/", import.meta.url),
);
const files = readdirSync(folder)
  .filter((name) => name.endsWith(".sql"))
  .sort();

let db: PGlite;

type Item = {
  id: string;
  test: string;
  title: string;
  status: string;
  startedAt: string;
  submittedAt: string | null;
  score: number | null;
  total: number | null;
};
type Page = { items: Item[]; next: string | null };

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

const list = (
  user: string,
  limit: number | null = 20,
  before: string | null = null,
) =>
  call<Page>(
    "authenticated",
    user,
    "select public.list_my_attempts($1, $2) as out",
    [limit, before],
  );

// Five tests, so one student can hold five attempts (only one may be open per
// test). Attempt n of Alice started n days into December, 10:00:00.123456 UTC.
async function seed() {
  await db.exec(`
    truncate public.tests cascade;
    insert into public.tests (id, slug, title, duration_minutes, marks_per_correct, marks_lost_per_wrong, published)
      select ('10000000-0000-0000-0000-00000000000' || n)::uuid, 'mock-' || n, 'Mock ' || n, 90, 1, 0.25, true
      from generate_series(1, 5) n;
    insert into public.attempts
      (id, user_id, test_id, status, started_at, ends_at, submitted_at,
       marks_per_correct, marks_lost_per_wrong, score, correct_count, wrong_count, blank_count)
    select ('30000000-0000-0000-0000-00000000000' || n)::uuid, '${ALICE}',
      ('10000000-0000-0000-0000-00000000000' || n)::uuid,
      case when n = 5 then 'in_progress' when n = 4 then 'expired' else 'submitted' end,
      timestamptz '2026-12-01 10:00:00.123456+00' + make_interval(days => n),
      timestamptz '2026-12-01 11:30:00+00' + make_interval(days => n),
      case when n = 5 then null else timestamptz '2026-12-01 11:00:00+00' + make_interval(days => n) end,
      1, 0.25,
      case when n = 5 then null else 2.75 end,
      case when n = 5 then null else 3 end,
      case when n = 5 then null else 1 end,
      case when n = 5 then null else 0 end
    from generate_series(1, 5) n;
    insert into public.attempts
      (id, user_id, test_id, status, started_at, ends_at, marks_per_correct, marks_lost_per_wrong)
    values ('40000000-0000-0000-0000-000000000001', '${BOB}',
      '10000000-0000-0000-0000-000000000001', 'in_progress',
      now(), now() + interval '90 minutes', 1, 0.25);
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
    insert into auth.users values ('${ALICE}'), ('${BOB}');
  `);
  for (const name of files)
    await db.exec(readFileSync(join(folder, name), "utf8"));
}, 60_000);

afterAll(async () => {
  await db?.close();
});

beforeEach(seed);

describe("who may call it", () => {
  it("is refused to anon at the door", async () => {
    await expect(
      call("anon", null, "select public.list_my_attempts() as out"),
    ).rejects.toThrow(/permission denied/i);
  });

  it("says not_signed_in when the signed-in role has no user", async () => {
    await expect(
      call("authenticated", null, "select public.list_my_attempts() as out"),
    ).rejects.toThrow(/not_signed_in/);
  });

  it("can be run again", async () => {
    const name = files.find((f) => f.endsWith("_list_my_attempts.sql"));
    expect(name).toBeDefined();
    await db.exec(readFileSync(join(folder, name!), "utf8"));
    await db.exec(readFileSync(join(folder, name!), "utf8"));
    expect((await list(ALICE)).items).toHaveLength(5);
  });
});

describe("what a student sees", () => {
  it("lists only their own attempts, newest first", async () => {
    const alice = await list(ALICE);
    expect(alice.items.map((i) => i.test)).toEqual([
      "mock-5",
      "mock-4",
      "mock-3",
      "mock-2",
      "mock-1",
    ]);
    expect(alice.next).toBeNull();

    const bob = await list(BOB);
    expect(bob.items).toHaveLength(1);
    expect(bob.items[0]!.id).toBe("40000000-0000-0000-0000-000000000001");
    expect(alice.items.map((i) => i.id)).not.toContain(bob.items[0]!.id);
  });

  it("returns an empty list for a student with no attempts", async () => {
    await db.exec(
      `insert into auth.users values ('00000000-0000-0000-0000-0000000000cc')`,
    );
    const page = await list("00000000-0000-0000-0000-0000000000cc");
    expect(page).toEqual({ items: [], next: null });
  });

  it("returns exactly the listed fields and never a key, answer or question", async () => {
    const { items } = await list(ALICE);
    for (const item of items) {
      expect(Object.keys(item).sort()).toEqual(
        [
          "id",
          "score",
          "startedAt",
          "status",
          "submittedAt",
          "test",
          "title",
          "total",
        ].sort(),
      );
    }
    const text = JSON.stringify(await list(ALICE));
    for (const word of [
      "correct",
      "explanation",
      "questions",
      "options",
      "stem",
    ]) {
      expect(text).not.toContain(word);
    }
  });

  it("shows score and total once over, and nulls while open", async () => {
    const { items } = await list(ALICE);
    const open = items.find((i) => i.test === "mock-5")!;
    expect(open).toMatchObject({
      status: "in_progress",
      score: null,
      total: null,
      submittedAt: null,
    });
    const done = items.find((i) => i.test === "mock-3")!;
    expect(done).toMatchObject({
      status: "submitted",
      title: "Mock 3",
      score: 2.75,
      total: 4,
    });
    expect(done.submittedAt).not.toBeNull();
    expect(items.find((i) => i.test === "mock-4")!.status).toBe("expired");
  });
});

describe("paging", () => {
  it("walks every attempt once with next and before", async () => {
    const seen: string[] = [];
    let before: string | null = null;
    let pages = 0;
    do {
      const page: Page = await list(ALICE, 2, before);
      pages += 1;
      seen.push(...page.items.map((i) => i.test));
      before = page.next;
    } while (before && pages < 10);
    expect(pages).toBe(3);
    expect(seen).toEqual(["mock-5", "mock-4", "mock-3", "mock-2", "mock-1"]);
  });

  it("gives next only when older attempts remain", async () => {
    expect((await list(ALICE, 5)).next).toBeNull();
    expect((await list(ALICE, 4)).next).not.toBeNull();
    expect((await list(ALICE, 100)).items).toHaveLength(5);
  });

  it("makes next a UTC text with microseconds that survives the round trip", async () => {
    const page = await list(ALICE, 1);
    expect(page.next).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{6}Z$/);
    expect(page.next).toBe("2026-12-06T10:00:00.123456Z");
    const rest = await list(ALICE, 20, page.next);
    expect(rest.items.map((i) => i.test)).toEqual([
      "mock-4",
      "mock-3",
      "mock-2",
      "mock-1",
    ]);
  });
});

describe("bad input", () => {
  it.each([0, -1, 101, null])("refuses limit %s", async (limit) => {
    await expect(list(ALICE, limit)).rejects.toThrow(/bad_input/);
  });
});
