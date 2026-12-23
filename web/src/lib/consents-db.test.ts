// @vitest-environment node
// Consents (queue task t55) on a real Postgres: the real migrations in PGlite, then
// two students and a signed-out caller. Supabase's auth schema and roles are stood
// in for by a few lines of SQL.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const ALICE = "00000000-0000-0000-0000-00000000000a";
const BOB = "00000000-0000-0000-0000-00000000000b";
const CAROL = "00000000-0000-0000-0000-0000000000cc";
const folder = fileURLToPath(
  new URL("../../../supabase/migrations/", import.meta.url),
);
const files = readdirSync(folder)
  .filter((name) => name.endsWith(".sql"))
  .sort();

let db: PGlite;

type Recorded = {
  kind: string;
  version: string;
  accepted: boolean;
  at: string;
  recorded: boolean;
};
type Latest = { kind: string; version: string; accepted: boolean; at: string };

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

const record = (
  user: string,
  kind: string | null,
  version: string | null,
  accepted: boolean | null,
) =>
  call<Recorded>(
    "authenticated",
    user,
    "select public.record_consent($1, $2, $3) as out",
    [kind, version, accepted],
  );
const mine = (user: string) =>
  call<Latest[]>("authenticated", user, "select public.my_consents() as out");

async function rows(user: string): Promise<number> {
  const { rows } = await db.query<{ n: number }>(
    "select count(*)::int as n from public.consents where user_id = $1",
    [user],
  );
  return rows[0]!.n;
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
    insert into auth.users values ('${ALICE}'), ('${BOB}'), ('${CAROL}');
  `);
  for (const name of files)
    await db.exec(readFileSync(join(folder, name), "utf8"));
}, 60_000);

afterAll(async () => {
  await db?.close();
});

beforeEach(async () => {
  await db.exec("truncate public.consents");
});

describe("who may call them", () => {
  it.each([
    "select public.record_consent('terms', 'v1', true) as out",
    "select public.my_consents() as out",
  ])("refuses anon at the door: %s", async (sql) => {
    await expect(call("anon", null, sql)).rejects.toThrow(/permission denied/i);
  });

  it.each([
    "select public.record_consent('terms', 'v1', true) as out",
    "select public.my_consents() as out",
  ])("says not_signed_in with no user: %s", async (sql) => {
    await expect(call("authenticated", null, sql)).rejects.toThrow(
      /not_signed_in/,
    );
  });

  it("is closed to every browser role on the table itself", async () => {
    await record(ALICE, "terms", "v1", true);
    for (const role of ["anon", "authenticated"] as const) {
      for (const sql of [
        "select * from public.consents",
        "insert into public.consents (user_id, kind, version, accepted) values ('" +
          ALICE +
          "', 'terms', 'v9', true)",
        "update public.consents set accepted = false",
        "delete from public.consents",
        "truncate public.consents",
      ]) {
        await db.query("select set_config('test.uid', $1, false)", [ALICE]);
        await db.exec(`set role ${role}`);
        try {
          await expect(db.query(sql)).rejects.toThrow(/permission denied/i);
        } finally {
          await db.exec("reset role");
        }
      }
    }
    expect(await rows(ALICE)).toBe(1);
  });

  it("can be run again", async () => {
    const name = files.find((f) => f.endsWith("_consents.sql"));
    expect(name).toBeDefined();
    await record(ALICE, "terms", "v1", true);
    await db.exec(readFileSync(join(folder, name!), "utf8"));
    await db.exec(readFileSync(join(folder, name!), "utf8"));
    expect(await mine(ALICE)).toHaveLength(1);
  });
});

describe("record_consent", () => {
  it("adds a row and says so", async () => {
    const out = await record(ALICE, "terms", "2026-12", true);
    expect(out).toMatchObject({
      kind: "terms",
      version: "2026-12",
      accepted: true,
      recorded: true,
    });
    expect(typeof out.at).toBe("string");
    expect(await rows(ALICE)).toBe(1);
  });

  it("changes nothing when the newest row for that kind already says the same", async () => {
    const first = await record(ALICE, "analytics", "v1", true);
    const again = await record(ALICE, "analytics", "v1", true);
    expect(again).toMatchObject({ recorded: false, at: first.at });
    expect(await rows(ALICE)).toBe(1);
  });

  it("keeps the history: a change is a new row, never an update", async () => {
    await record(ALICE, "analytics", "v1", true);
    await record(ALICE, "analytics", "v1", false);
    await record(ALICE, "analytics", "v1", true);
    await record(ALICE, "analytics", "v2", true);
    expect(await rows(ALICE)).toBe(4);
    const { rows: all } = await db.query<{
      accepted: boolean;
      version: string;
    }>(
      "select accepted, version from public.consents where user_id = $1 order by id",
      [ALICE],
    );
    expect(all).toEqual([
      { accepted: true, version: "v1" },
      { accepted: false, version: "v1" },
      { accepted: true, version: "v1" },
      { accepted: true, version: "v2" },
    ]);
  });

  it("trims the version", async () => {
    const out = await record(ALICE, "privacy", "  v3  ", true);
    expect(out.version).toBe("v3");
    expect((await record(ALICE, "privacy", "v3", true)).recorded).toBe(false);
  });

  it.each([
    ["an unknown kind", "marketing", "v1", true],
    ["a null kind", null, "v1", true],
    ["a null version", "terms", null, true],
    ["an empty version", "terms", "   ", true],
    ["a version over 40 characters", "terms", "x".repeat(41), true],
    ["a null accepted", "terms", "v1", null],
  ])("refuses %s", async (_label, kind, version, accepted) => {
    await expect(record(ALICE, kind, version, accepted)).rejects.toThrow(
      /bad_input/,
    );
    expect(await rows(ALICE)).toBe(0);
  });

  it("accepts a version of exactly 40 characters", async () => {
    expect((await record(ALICE, "terms", "x".repeat(40), true)).recorded).toBe(
      true,
    );
  });

  it("stops at 200 rows per student, and lets others carry on", async () => {
    await db.exec(`
      insert into public.consents (user_id, kind, version, accepted)
      select '${ALICE}', 'analytics', 'v' || n, true from generate_series(1, 200) n;
    `);
    await expect(record(ALICE, "terms", "v1", true)).rejects.toThrow(
      /limit_reached/,
    );
    expect(await rows(ALICE)).toBe(200);
    // the state already on record is still a no-op, not an error
    expect((await record(ALICE, "analytics", "v200", true)).recorded).toBe(
      false,
    );
    expect((await record(BOB, "terms", "v1", true)).recorded).toBe(true);
  });
});

describe("my_consents", () => {
  it("is empty for a student with no consents", async () => {
    expect(await mine(ALICE)).toEqual([]);
  });

  it("gives the newest row of each kind, in a fixed order, latest wins", async () => {
    await record(ALICE, "email", "v1", true);
    await record(ALICE, "analytics", "v1", true);
    await record(ALICE, "terms", "v1", true);
    await record(ALICE, "analytics", "v1", false);
    await record(ALICE, "terms", "v2", true);
    const out = await mine(ALICE);
    expect(out.map((c) => [c.kind, c.version, c.accepted])).toEqual([
      ["terms", "v2", true],
      ["analytics", "v1", false],
      ["email", "v1", true],
    ]);
  });

  it("breaks a tie on the same instant by the later row", async () => {
    await db.exec(`
      insert into public.consents (user_id, kind, version, accepted, at)
      values ('${ALICE}', 'terms', 'v1', true, '2026-12-01 10:00+00'),
             ('${ALICE}', 'terms', 'v1', false, '2026-12-01 10:00+00');
    `);
    expect((await mine(ALICE))[0]).toMatchObject({ accepted: false });
  });

  it("holds only the caller's own rows", async () => {
    await record(ALICE, "terms", "v1", true);
    await record(BOB, "privacy", "v7", false);
    expect((await mine(ALICE)).map((c) => c.kind)).toEqual(["terms"]);
    expect(await mine(BOB)).toEqual([
      expect.objectContaining({
        kind: "privacy",
        version: "v7",
        accepted: false,
      }),
    ]);
  });

  it("returns exactly kind, version, accepted and at", async () => {
    await record(ALICE, "terms", "v1", true);
    expect(Object.keys((await mine(ALICE))[0]!).sort()).toEqual([
      "accepted",
      "at",
      "kind",
      "version",
    ]);
  });
});

describe("append-only", () => {
  it("refuses an update even from the table's owner", async () => {
    await record(ALICE, "terms", "v1", true);
    await expect(
      db.query("update public.consents set accepted = false"),
    ).rejects.toThrow(/consents_append_only/);
    expect((await mine(ALICE))[0]).toMatchObject({ accepted: true });
  });
});

describe("export and delete of a student's own data", () => {
  type Exported = { consents: Latest[] };
  type Deleted = { deleted: { consents: number } };
  const exportOf = (user: string) =>
    call<Exported>(
      "authenticated",
      user,
      "select public.export_my_data() as out",
    );
  const deleteOf = (user: string) =>
    call<Deleted>(
      "authenticated",
      user,
      "select public.delete_my_data() as out",
    );

  it("exports the whole consent history, oldest first, and only the caller's", async () => {
    await record(ALICE, "analytics", "v1", true);
    await record(ALICE, "analytics", "v1", false);
    await record(ALICE, "terms", "v1", true);
    await record(BOB, "email", "v1", true);
    const out = await exportOf(ALICE);
    expect(out.consents.map((c) => [c.kind, c.accepted])).toEqual([
      ["analytics", true],
      ["analytics", false],
      ["terms", true],
    ]);
    expect(JSON.stringify(out)).not.toContain('"email"');
    expect((await exportOf(CAROL)).consents).toEqual([]);
  });

  it("deletes the caller's consents, says how many, and leaves other students", async () => {
    await record(ALICE, "analytics", "v1", true);
    await record(ALICE, "analytics", "v1", false);
    await record(BOB, "terms", "v1", true);
    expect(await deleteOf(ALICE)).toMatchObject({ deleted: { consents: 2 } });
    expect(await rows(ALICE)).toBe(0);
    expect(await rows(BOB)).toBe(1);
    expect(await deleteOf(ALICE)).toMatchObject({ deleted: { consents: 0 } });
  });

  it("lets a student record again after deleting", async () => {
    await record(ALICE, "terms", "v1", true);
    await deleteOf(ALICE);
    expect((await record(ALICE, "terms", "v1", true)).recorded).toBe(true);
  });
});
