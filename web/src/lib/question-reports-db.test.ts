// @vitest-environment node
// Question error reports (queue task t52, T-034) on a real Postgres: the real
// migrations in PGlite, then two students, a signed-out caller and the service role.
// Supabase's auth schema and roles are stood in for by a few lines of SQL.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const ALICE = "00000000-0000-0000-0000-00000000000a";
const BOB = "00000000-0000-0000-0000-00000000000b";
const TEST1 = "10000000-0000-0000-0000-000000000001";
const TEST2 = "10000000-0000-0000-0000-000000000002";
const folder = fileURLToPath(
  new URL("../../../supabase/migrations/", import.meta.url),
);
const files = readdirSync(folder)
  .filter((name) => name.endsWith(".sql"))
  .sort();

let db: PGlite;

type Role = "anon" | "authenticated" | "service_role";
type Sent = { id: string; created: boolean };
type Item = {
  id: string;
  userId: string;
  questionId: string;
  test: string | null;
  kind: string;
  note: string | null;
  status: string;
  createdAt: string;
  handledAt: string | null;
};
type Page = { items: Item[]; next: string | null };
type Handled = { id: string; status: string; handledAt: string };

async function call<T>(
  role: Role,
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

const report = (
  user: string | null,
  question: string | null,
  kind: string | null,
  note: string | null = null,
  attempt: string | null = null,
) =>
  call<Sent>(
    user ? "authenticated" : "anon",
    user,
    "select public.report_question($1, $2, $3, $4) as out",
    [question, kind, note, attempt],
  );
const list = (status: string | null, limit: number, before: string | null) =>
  call<Page>(
    "service_role",
    null,
    "select public.list_question_reports($1, $2, $3::timestamptz) as out",
    [status, limit, before],
  );
const handle = (id: string, status: string | null) =>
  call<Handled>(
    "service_role",
    null,
    "select public.handle_question_report($1::uuid, $2) as out",
    [id, status],
  );
async function startAttempt(user: string, slug: string): Promise<string> {
  const out = await call<{ id: string }>(
    "authenticated",
    user,
    "select public.start_attempt($1) as out",
    [slug],
  );
  return out.id;
}

async function count(where = "true"): Promise<number> {
  const { rows } = await db.query<{ n: number }>(
    `select count(*)::int as n from public.question_reports where ${where}`,
  );
  return rows[0]!.n;
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role;
    create schema auth;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable
      as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    grant usage on schema auth, public to anon, authenticated, service_role;
    grant execute on function auth.uid() to anon, authenticated, service_role;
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
    truncate public.question_reports;
    insert into auth.users values ('${ALICE}'), ('${BOB}') on conflict do nothing;
    insert into public.tests values
      ('${TEST1}', 'mock-1', 'Mock 1', 90, 1, 0.25, true),
      ('${TEST2}', 'mock-2', 'Mock 2', 90, 1, 0.25, true);
    insert into public.test_questions
      select '${TEST1}', n, 'QA-' || n, case when n < 2 then 'verbal' else 'logical' end,
        'stem ' || n, '["a","b","c","d"]' from generate_series(0, 3) n;
    insert into public.test_questions
      select '${TEST2}', n, 'QB-' || n, case when n < 2 then 'verbal' else 'logical' end,
        'stem ' || n, '["a","b","c","d"]' from generate_series(0, 3) n;
    insert into public.answer_keys
      select '${TEST1}', n, n, '{"why":"secret"}' from generate_series(0, 3) n;
    insert into public.answer_keys
      select '${TEST2}', n, n, '{"why":"secret"}' from generate_series(0, 3) n;
  `);
});

describe("who may call them", () => {
  it("refuses anon at the door", async () => {
    await expect(report(null, "QA-1", "typo")).rejects.toThrow(
      /permission denied/i,
    );
    for (const sql of [
      "select public.list_question_reports('open', 10, null) as out",
      "select public.handle_question_report('" + ALICE + "', 'seen') as out",
    ])
      await expect(call("anon", null, sql)).rejects.toThrow(
        /permission denied/i,
      );
  });

  it("says not_signed_in when there is no user", async () => {
    await expect(
      call(
        "authenticated",
        null,
        "select public.report_question('QA-1', 'typo') as out",
      ),
    ).rejects.toThrow(/not_signed_in/);
  });

  it("keeps the queue functions away from signed-in students", async () => {
    await expect(
      call(
        "authenticated",
        ALICE,
        "select public.list_question_reports('open', 10, null) as out",
      ),
    ).rejects.toThrow(/permission denied/i);
    await expect(
      call(
        "authenticated",
        ALICE,
        "select public.handle_question_report('" + ALICE + "', 'seen') as out",
      ),
    ).rejects.toThrow(/permission denied/i);
  });

  it("keeps report_question away from the service role", async () => {
    await expect(
      call(
        "service_role",
        ALICE,
        "select public.report_question('QA-1', 'typo') as out",
      ),
    ).rejects.toThrow(/permission denied/i);
  });

  it("is closed to every browser role on the table itself", async () => {
    await startAttempt(ALICE, "mock-1");
    await report(ALICE, "QA-1", "typo", "x");
    for (const role of ["anon", "authenticated"] as const) {
      for (const sql of [
        "select * from public.question_reports",
        "insert into public.question_reports (user_id, question_id, kind) values ('" +
          ALICE +
          "', 'QA-2', 'typo')",
        "update public.question_reports set status = 'fixed'",
        "delete from public.question_reports",
        "truncate public.question_reports",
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
    expect(await count()).toBe(1);
  });
});

describe("report_question", () => {
  it("stores a report and returns only its id", async () => {
    const attempt = await startAttempt(ALICE, "mock-1");
    const out = await report(
      ALICE,
      "QA-1",
      "wrong_answer",
      "key is b",
      attempt,
    );
    expect(Object.keys(out).sort()).toEqual(["created", "id"]);
    expect(out.created).toBe(true);
    const { rows } = await db.query<{
      user_id: string;
      question_id: string;
      attempt_id: string;
      kind: string;
      note: string;
      status: string;
      handled_at: string | null;
    }>("select * from public.question_reports");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      user_id: ALICE,
      question_id: "QA-1",
      attempt_id: attempt,
      kind: "wrong_answer",
      note: "key is b",
      status: "open",
      handled_at: null,
    });
  });

  it("works without an attempt id when the student has been given the question", async () => {
    await startAttempt(ALICE, "mock-1");
    const out = await report(ALICE, "QA-3", "unclear");
    expect(out.created).toBe(true);
    const { rows } = await db.query<{ attempt_id: string | null }>(
      "select attempt_id from public.question_reports",
    );
    expect(rows[0]!.attempt_id).toBeNull();
  });

  it("trims the note, and stores an empty note as null", async () => {
    await startAttempt(ALICE, "mock-1");
    await report(ALICE, "QA-1", "typo", "  spelt wrong  ");
    await report(ALICE, "QA-2", "typo", "   ");
    const { rows } = await db.query<{
      question_id: string;
      note: string | null;
    }>(
      "select question_id, note from public.question_reports order by question_id",
    );
    expect(rows).toEqual([
      { question_id: "QA-1", note: "spelt wrong" },
      { question_id: "QA-2", note: null },
    ]);
  });

  it("accepts a note of exactly 1000 characters and refuses 1001", async () => {
    await startAttempt(ALICE, "mock-1");
    await expect(
      report(ALICE, "QA-1", "other", "a".repeat(1000)),
    ).resolves.toMatchObject({ created: true });
    await expect(
      report(ALICE, "QA-2", "other", "a".repeat(1001)),
    ).rejects.toThrow(/bad_input/);
    expect(await count()).toBe(1);
  });

  it.each([
    ["an unknown kind", "QA-1", "spam"],
    ["no kind", "QA-1", null],
    ["no question id", null, "typo"],
    ["a blank question id", "   ", "typo"],
    ["a 41 character question id", "Q".repeat(41), "typo"],
  ])("refuses %s with bad_input", async (_name, question, kind) => {
    await startAttempt(ALICE, "mock-1");
    await expect(report(ALICE, question, kind)).rejects.toThrow(/bad_input/);
    expect(await count()).toBe(0);
  });

  it("answers not_found for a question the student was never given", async () => {
    await startAttempt(ALICE, "mock-1");
    // a real question, but only in mock-2, which Alice has not started
    await expect(report(ALICE, "QB-1", "typo")).rejects.toThrow(/not_found/);
    // an id that exists nowhere gives the same answer
    await expect(report(ALICE, "NOPE-1", "typo")).rejects.toThrow(/not_found/);
    // a student with no attempt at all
    await expect(report(BOB, "QA-1", "typo")).rejects.toThrow(/not_found/);
    expect(await count()).toBe(0);
  });

  it("refuses another student's attempt id", async () => {
    await startAttempt(ALICE, "mock-1");
    const bobs = await startAttempt(BOB, "mock-1");
    await expect(report(ALICE, "QA-1", "typo", null, bobs)).rejects.toThrow(
      /not_found/,
    );
    expect(await count()).toBe(0);
  });

  it("checks the question against the named attempt's own test", async () => {
    const first = await startAttempt(ALICE, "mock-1");
    await startAttempt(ALICE, "mock-2");
    // QB-1 is in a test Alice has taken, but not in the attempt she names
    await expect(report(ALICE, "QB-1", "typo", null, first)).rejects.toThrow(
      /not_found/,
    );
    await expect(report(ALICE, "QB-1", "typo")).resolves.toMatchObject({
      created: true,
    });
  });

  it("replaces the note on a repeat and creates nothing new", async () => {
    await startAttempt(ALICE, "mock-1");
    const a = await report(ALICE, "QA-1", "typo", "first");
    const b = await report(ALICE, "QA-1", "typo", "second");
    expect(b).toEqual({ id: a.id, created: false });
    expect(await count()).toBe(1);
    const { rows } = await db.query<{ note: string }>(
      "select note from public.question_reports",
    );
    expect(rows[0]!.note).toBe("second");
  });

  it("keeps the named attempt when a repeat does not name one", async () => {
    const attempt = await startAttempt(ALICE, "mock-1");
    await report(ALICE, "QA-1", "typo", "first", attempt);
    await report(ALICE, "QA-1", "typo", "second");
    const { rows } = await db.query<{ attempt_id: string | null }>(
      "select attempt_id from public.question_reports",
    );
    expect(rows[0]!.attempt_id).toBe(attempt);
  });

  it("allows one open report per kind, and per student", async () => {
    await startAttempt(ALICE, "mock-1");
    await startAttempt(BOB, "mock-1");
    await report(ALICE, "QA-1", "typo");
    await report(ALICE, "QA-1", "unclear");
    await report(BOB, "QA-1", "typo");
    expect(await count()).toBe(3);
  });

  it("lets the student report again once the editor has handled it", async () => {
    await startAttempt(ALICE, "mock-1");
    const first = await report(ALICE, "QA-1", "typo");
    await handle(first.id, "fixed");
    const again = await report(ALICE, "QA-1", "typo", "still wrong");
    expect(again.created).toBe(true);
    expect(again.id).not.toBe(first.id);
    expect(await count("status = 'open'")).toBe(1);
    expect(await count()).toBe(2);
  });
});

describe("the 20 reports in 24 hours limit", () => {
  const fill = (user: string, n: number, status = "rejected") =>
    db.query(
      `insert into public.question_reports (user_id, question_id, kind, status)
       select $1::uuid, 'X' || g, 'typo', $2 from generate_series(1, $3::int) g`,
      [user, status, n],
    );

  it("refuses the 21st new report with rate_limited", async () => {
    await startAttempt(ALICE, "mock-1");
    await fill(ALICE, 20);
    await expect(report(ALICE, "QA-1", "typo")).rejects.toThrow(/rate_limited/);
    expect(await count("question_id = 'QA-1'")).toBe(0);
  });

  it("lets the 20th through", async () => {
    await startAttempt(ALICE, "mock-1");
    await fill(ALICE, 19);
    await expect(report(ALICE, "QA-1", "typo")).resolves.toMatchObject({
      created: true,
    });
  });

  it("does not count a repeat of an open report", async () => {
    await startAttempt(ALICE, "mock-1");
    await report(ALICE, "QA-1", "typo", "first");
    await fill(ALICE, 19);
    await expect(
      report(ALICE, "QA-1", "typo", "second"),
    ).resolves.toMatchObject({ created: false });
    await expect(report(ALICE, "QA-2", "typo")).rejects.toThrow(/rate_limited/);
  });

  it("forgets reports older than 24 hours", async () => {
    await startAttempt(ALICE, "mock-1");
    await fill(ALICE, 20);
    await db.exec(
      "update public.question_reports set created_at = now() - interval '25 hours'",
    );
    await expect(report(ALICE, "QA-1", "typo")).resolves.toMatchObject({
      created: true,
    });
  });

  it("counts each student on their own", async () => {
    await startAttempt(ALICE, "mock-1");
    await startAttempt(BOB, "mock-1");
    await fill(ALICE, 20);
    await expect(report(BOB, "QA-1", "typo")).resolves.toMatchObject({
      created: true,
    });
  });
});

describe("list_question_reports (service role)", () => {
  async function seed(): Promise<string[]> {
    const attempt = await startAttempt(ALICE, "mock-1");
    await startAttempt(BOB, "mock-1");
    const a = await report(ALICE, "QA-0", "typo", "one", attempt);
    const b = await report(ALICE, "QA-1", "wrong_answer", "two");
    const c = await report(BOB, "QA-2", "unclear", "three");
    await db.exec(`
      update public.question_reports set created_at = '2026-12-20T10:00:00Z' where question_id = 'QA-0';
      update public.question_reports set created_at = '2026-12-20T10:01:00Z' where question_id = 'QA-1';
      update public.question_reports set created_at = '2026-12-20T10:02:00Z' where question_id = 'QA-2';
    `);
    return [a.id, b.id, c.id];
  }

  it("lists open reports newest first with the reporter and the test", async () => {
    const [a, b, c] = await seed();
    const page = await list("open", 50, null);
    expect(page.next).toBeNull();
    expect(page.items.map((i) => i.id)).toEqual([c, b, a]);
    expect(page.items[2]).toMatchObject({
      userId: ALICE,
      questionId: "QA-0",
      test: "mock-1",
      kind: "typo",
      note: "one",
      status: "open",
      handledAt: null,
    });
    // no attempt named, so no test
    expect(page.items[1]!.test).toBeNull();
    expect(page.items[0]!.userId).toBe(BOB);
  });

  it("returns an empty list, not null, when there is nothing", async () => {
    expect(await list("open", 10, null)).toEqual({ items: [], next: null });
  });

  it("filters by status, and 'all' shows every status", async () => {
    const [a, b, c] = await seed();
    await handle(b!, "seen");
    await handle(a!, "fixed");
    expect((await list("open", 50, null)).items.map((i) => i.id)).toEqual([c]);
    expect((await list("seen", 50, null)).items.map((i) => i.id)).toEqual([b]);
    expect((await list("fixed", 50, null)).items.map((i) => i.id)).toEqual([a]);
    expect((await list("rejected", 50, null)).items).toEqual([]);
    expect((await list("all", 50, null)).items).toHaveLength(3);
  });

  it("pages with a cursor", async () => {
    const [a, b, c] = await seed();
    const first = await list("open", 2, null);
    expect(first.items.map((i) => i.id)).toEqual([c, b]);
    expect(first.next).toBe("2026-12-20T10:01:00.000000Z");
    const second = await list("open", 2, first.next);
    expect(second.items.map((i) => i.id)).toEqual([a]);
    expect(second.next).toBeNull();
  });

  it("gives no next page when the last page is exactly full", async () => {
    await seed();
    const page = await list("open", 3, null);
    expect(page.items).toHaveLength(3);
    expect(page.next).toBeNull();
  });

  it.each([
    ["an unknown status", "done", 10],
    ["no status", null, 10],
    ["a limit of 0", "open", 0],
    ["a limit of 201", "open", 201],
  ])("refuses %s with bad_input", async (_name, status, limit) => {
    await expect(list(status, limit, null)).rejects.toThrow(/bad_input/);
  });
});

describe("handle_question_report (service role)", () => {
  it.each(["seen", "fixed", "rejected"])(
    "moves a report to %s",
    async (status) => {
      await startAttempt(ALICE, "mock-1");
      const sent = await report(ALICE, "QA-1", "typo");
      const out = await handle(sent.id, status);
      expect(out.id).toBe(sent.id);
      expect(out.status).toBe(status);
      expect(out.handledAt).toBeTruthy();
      const { rows } = await db.query<{ status: string; handled_at: string }>(
        "select status, handled_at from public.question_reports",
      );
      expect(rows[0]!.status).toBe(status);
      expect(rows[0]!.handled_at).toBeTruthy();
    },
  );

  it.each(["open", "all", "done", null])(
    "refuses %s as a new status",
    async (status) => {
      await startAttempt(ALICE, "mock-1");
      const sent = await report(ALICE, "QA-1", "typo");
      await expect(handle(sent.id, status)).rejects.toThrow(/bad_input/);
      expect(await count("status = 'open'")).toBe(1);
    },
  );

  it("says not_found for an id that does not exist", async () => {
    await expect(
      handle("20000000-0000-0000-0000-000000000009", "seen"),
    ).rejects.toThrow(/not_found/);
  });
});

describe("what deleting does", () => {
  it("deletes a student's reports with the account, and nobody else's", async () => {
    await startAttempt(ALICE, "mock-1");
    await startAttempt(BOB, "mock-1");
    await report(ALICE, "QA-1", "typo");
    await report(BOB, "QA-1", "typo");
    // attempts go with the account too, so only the reports' own cascade is in question
    await db.query("delete from auth.users where id = $1", [ALICE]);
    expect(await count(`user_id = '${ALICE}'`)).toBe(0);
    expect(await count(`user_id = '${BOB}'`)).toBe(1);
  });

  it("keeps the report, and forgets the attempt, when the attempt is deleted", async () => {
    const attempt = await startAttempt(ALICE, "mock-1");
    await report(ALICE, "QA-1", "typo", "kept", attempt);
    await db.query("delete from public.attempts where id = $1", [attempt]);
    const { rows } = await db.query<{
      attempt_id: string | null;
      note: string;
    }>("select attempt_id, note from public.question_reports");
    expect(rows).toEqual([{ attempt_id: null, note: "kept" }]);
  });
});
