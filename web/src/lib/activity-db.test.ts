// @vitest-environment node
// my_activity (queue task t56) on a real Postgres: the real migrations in PGlite,
// then students, a stranger and a signed-out caller. Supabase's auth schema and
// roles are stood in for by a few lines of SQL.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const ALICE = "00000000-0000-0000-0000-00000000000a";
const BOB = "00000000-0000-0000-0000-00000000000b";
const NEPAL = 345;
const folder = fileURLToPath(
  new URL("../../../supabase/migrations/", import.meta.url),
);
const files = readdirSync(folder)
  .filter((name) => name.endsWith(".sql"))
  .sort();

let db: PGlite;

type Day = {
  day: string;
  minutes: number;
  questions: number;
  attempts: number;
};
type Activity = {
  today: string;
  days: Day[];
  currentStreak: number;
  longestStreak: number;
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

const activity = (
  user: string,
  days: number | null = 30,
  offset: number | null = NEPAL,
) =>
  call<Activity>(
    "authenticated",
    user,
    "select public.my_activity($1, $2) as out",
    [days, offset],
  );

async function todayLocal(offset = NEPAL): Promise<string> {
  const { rows } = await db.query<{ d: string }>(
    `select (((now() at time zone 'utc') + make_interval(mins => $1))::date)::text as d`,
    [offset],
  );
  return rows[0].d;
}

let testNo = 0;

// One finished attempt that ended `daysAgo` local days ago at `at` local time
// (Nepal), lasting `minutes`, with `answered` answers chosen and `blank` left blank.
async function ended(
  user: string,
  daysAgo: number,
  at = "10:00",
  opts: {
    minutes?: number;
    answered?: number;
    blank?: number;
    status?: string;
  } = {},
) {
  const { minutes = 30, answered = 0, blank = 0, status = "submitted" } = opts;
  testNo += 1;
  const id = `50000000-0000-0000-0000-${String(testNo).padStart(12, "0")}`;
  await db.query(
    `insert into public.attempts
       (id, user_id, test_id, status, started_at, ends_at, submitted_at,
        marks_per_correct, marks_lost_per_wrong)
     select $1::uuid, $2::uuid, '10000000-0000-0000-0000-000000000001', $3,
       s.sub - make_interval(mins => $5), s.sub + interval '1 minute', s.sub, 1, 0.25
     from (select ((((now() at time zone 'utc') + make_interval(mins => ${NEPAL}))::date - $4::int)::timestamp
             + $6::time - make_interval(mins => ${NEPAL})) at time zone 'utc' as sub) s`,
    [id, user, status, daysAgo, minutes, at],
  );
  for (let i = 0; i < answered + blank; i += 1) {
    await db.query(
      `insert into public.attempt_answers (attempt_id, position, chosen, client_seq)
       values ($1, $2, $3, 1)`,
      [id, i, i < answered ? 1 : null],
    );
  }
}

async function open(user: string) {
  testNo += 1;
  await db.query(
    `insert into public.attempts
       (id, user_id, test_id, status, started_at, ends_at, marks_per_correct, marks_lost_per_wrong)
     values ($1, $2, '10000000-0000-0000-0000-000000000001', 'in_progress',
       now(), now() + interval '90 minutes', 1, 0.25)`,
    [`50000000-0000-0000-0000-${String(testNo).padStart(12, "0")}`, user],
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

beforeEach(async () => {
  await db.exec(`
    truncate public.tests cascade;
    insert into public.tests (id, slug, title, duration_minutes, marks_per_correct, marks_lost_per_wrong, published)
      values ('10000000-0000-0000-0000-000000000001', 'mock-1', 'Mock 1', 90, 1, 0.25, true);
  `);
});

describe("who may call it", () => {
  it("is refused to anon at the door", async () => {
    await expect(
      call("anon", null, "select public.my_activity() as out"),
    ).rejects.toThrow(/permission denied/i);
  });

  it("says not_signed_in when the signed-in role has no user", async () => {
    await expect(
      call("authenticated", null, "select public.my_activity() as out"),
    ).rejects.toThrow(/not_signed_in/);
  });

  it("refuses a bad window or offset", async () => {
    for (const [days, offset] of [
      [0, NEPAL],
      [367, NEPAL],
      [null, NEPAL],
      [30, 841],
      [30, -841],
      [30, null],
    ] as const) {
      await expect(activity(ALICE, days, offset)).rejects.toThrow(/bad_input/);
    }
  });

  it("accepts the edges of the window", async () => {
    await expect(activity(ALICE, 1, -840)).resolves.toBeTruthy();
    await expect(activity(ALICE, 366, 840)).resolves.toBeTruthy();
  });

  it("can be run again", async () => {
    const own = files.filter((f) => /_my_activity(_numeric)?\.sql$/.test(f));
    expect(own).toHaveLength(2);
    for (const name of [...own, ...own])
      await db.exec(readFileSync(join(folder, name), "utf8"));
    await ended(ALICE, 0);
    expect((await activity(ALICE)).currentStreak).toBe(1);
  });
});

describe("what it reports", () => {
  it("is empty for a student with no attempts", async () => {
    const out = await activity(ALICE);
    expect(out.days).toEqual([]);
    expect(out.currentStreak).toBe(0);
    expect(out.longestStreak).toBe(0);
    expect(out.today).toBe(await todayLocal());
  });

  it("adds up the attempts that ended on one day", async () => {
    await ended(ALICE, 1, "09:00", { minutes: 30, answered: 3, blank: 2 });
    await ended(ALICE, 1, "20:00", { minutes: 45, answered: 5 });
    const out = await activity(ALICE);
    expect(out.days).toEqual([
      { day: expect.any(String), minutes: 75, questions: 8, attempts: 2 },
    ]);
  });

  it("counts a typed number as an answered question", async () => {
    await ended(ALICE, 0, "10:00", { answered: 1, blank: 2 });
    await db.exec(
      "update public.attempt_answers set chosen_number = 7.2 where position = 1",
    );
    expect((await activity(ALICE)).days[0].questions).toBe(2);
  });

  it("counts expired attempts and ignores open ones", async () => {
    await ended(ALICE, 0, "08:00", {
      status: "expired",
      answered: 2,
      minutes: 90,
    });
    await open(ALICE);
    const out = await activity(ALICE);
    expect(out.days).toHaveLength(1);
    expect(out.days[0]).toMatchObject({
      minutes: 90,
      questions: 2,
      attempts: 1,
    });
    expect(out.currentStreak).toBe(1);
  });

  it("lists days oldest first, with no empty days", async () => {
    await ended(ALICE, 5);
    await ended(ALICE, 0);
    await ended(ALICE, 2);
    const out = await activity(ALICE);
    expect(out.days.map((d) => d.day)).toEqual([
      expect.any(String),
      expect.any(String),
      await todayLocal(),
    ]);
    expect(out.days.map((d) => d.day)).toEqual(
      [...out.days.map((d) => d.day)].sort(),
    );
  });

  it("never counts another student's attempts", async () => {
    await ended(BOB, 0, "10:00", { answered: 4 });
    await ended(BOB, 1);
    const out = await activity(ALICE);
    expect(out.days).toEqual([]);
    expect(out.currentStreak).toBe(0);
    expect((await activity(BOB)).currentStreak).toBe(2);
  });

  it("returns only counts, never a question, answer or key", async () => {
    await ended(ALICE, 0, "10:00", { answered: 2 });
    const out = await activity(ALICE);
    expect(Object.keys(out).sort()).toEqual([
      "currentStreak",
      "days",
      "longestStreak",
      "today",
    ]);
    expect(Object.keys(out.days[0]).sort()).toEqual([
      "attempts",
      "day",
      "minutes",
      "questions",
    ]);
  });
});

describe("streaks", () => {
  it("counts today and the days before it", async () => {
    await ended(ALICE, 0);
    await ended(ALICE, 1);
    await ended(ALICE, 2);
    const out = await activity(ALICE);
    expect(out.currentStreak).toBe(3);
    expect(out.longestStreak).toBe(3);
  });

  it("keeps the streak alive while today is still empty", async () => {
    await ended(ALICE, 1);
    await ended(ALICE, 2);
    const out = await activity(ALICE);
    expect(out.currentStreak).toBe(2);
  });

  it("breaks once a whole day has passed", async () => {
    await ended(ALICE, 2);
    await ended(ALICE, 3);
    await ended(ALICE, 4);
    const out = await activity(ALICE);
    expect(out.currentStreak).toBe(0);
    expect(out.longestStreak).toBe(3);
  });

  it("stops at a gap, and the longest run can be an older one", async () => {
    for (const n of [0, 3, 4, 5, 6]) await ended(ALICE, n);
    const out = await activity(ALICE);
    expect(out.currentStreak).toBe(1);
    expect(out.longestStreak).toBe(4);
  });

  it("counts a day once however many attempts ended on it", async () => {
    for (const at of ["06:00", "12:00", "23:00"]) await ended(ALICE, 0, at);
    await ended(ALICE, 1, "01:00");
    const out = await activity(ALICE);
    expect(out.currentStreak).toBe(2);
    expect(out.days.at(-1)?.attempts).toBe(3);
  });

  it("uses the whole history for streaks but only p_days for the list", async () => {
    for (let n = 0; n < 40; n += 1) await ended(ALICE, n);
    const week = await activity(ALICE, 7);
    expect(week.days).toHaveLength(7);
    expect(week.currentStreak).toBe(40);
    expect(week.longestStreak).toBe(40);
    const one = await activity(ALICE, 1);
    expect(one.days).toHaveLength(1);
    expect(one.days[0].day).toBe(await todayLocal());
  });

  it("does not let an open attempt keep a streak going", async () => {
    await ended(ALICE, 1);
    await open(ALICE);
    expect((await activity(ALICE)).currentStreak).toBe(1);
  });
});

describe("the day boundary", () => {
  it("puts 00:30 Nepal time on the Nepal day, not the UTC day", async () => {
    await ended(ALICE, 0, "00:30");
    const nepal = await activity(ALICE, 30, NEPAL);
    expect(nepal.days).toHaveLength(1);
    expect(nepal.days[0].day).toBe(await todayLocal(NEPAL));
    // The same instant is still the day before in UTC.
    const utc = await activity(ALICE, 30, 0);
    const { rows } = await db.query<{ d: string }>(
      `select ((${"'" + (await todayLocal(NEPAL)) + "'"}::date) - 1)::text as d`,
    );
    expect(utc.days.map((d) => d.day)).toContain(rows[0].d);
  });

  it("puts 23:59 Nepal time on the same Nepal day", async () => {
    await ended(ALICE, 1, "23:59");
    const out = await activity(ALICE);
    const { rows } = await db.query<{ d: string }>(
      `select ((${"'" + (await todayLocal()) + "'"}::date) - 1)::text as d`,
    );
    expect(out.days).toHaveLength(1);
    expect(out.days[0].day).toBe(rows[0].d);
  });

  it("splits attempts on either side of midnight into two days", async () => {
    await ended(ALICE, 1, "23:59");
    await ended(ALICE, 0, "00:01");
    const out = await activity(ALICE);
    expect(out.days).toHaveLength(2);
    expect(out.currentStreak).toBe(2);
  });
});
