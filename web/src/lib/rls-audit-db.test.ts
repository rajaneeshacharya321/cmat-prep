// @vitest-environment node
// RLS audit (docs/BACKEND.md box 12, queue task t32). Runs every migration in
// PGlite and then asks, role by role, what a browser can do to every table and
// function. The first block reads the catalogs, so a table, view or function added
// later without the same care fails here before it can ship. Supabase's auth
// schema and roles are stood in for by a few lines of SQL, as in attempts-db.test.ts.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const ALICE = "00000000-0000-0000-0000-00000000000a";
const BOB = "00000000-0000-0000-0000-00000000000b";
const TEST = "10000000-0000-0000-0000-000000000001";
const NOBODY_ATTEMPT = "20000000-0000-0000-0000-000000000009";

const folder = fileURLToPath(
  new URL("../../../supabase/migrations/", import.meta.url),
);
const files = readdirSync(folder)
  .filter((name) => name.endsWith(".sql"))
  .sort();

// Every public table, with one column an UPDATE can safely name. A table that is
// not listed here fails the "covered" test below, so it cannot be forgotten.
const TABLES: Record<string, string> = {
  sheets: "score",
  profiles: "exam_date_at",
  tests: "title",
  test_questions: "stem",
  answer_keys: "correct",
  attempts: "score",
  attempt_answers: "chosen",
  attempt_answer_operations: "operation_id",
  bookmarks: "created_at",
  consents: "at",
  question_reports: "note",
  editors: "added_at",
  exam_settings: "sources",
  notices: "updated_at",
  mistake_notebooks: "updated_at",
  practice_answers: "answered_at",
};
// Tables no browser role may touch at all; students go through the functions.
const SERVER_ONLY = [
  "practice_answers",
  "tests",
  "test_questions",
  "answer_keys",
  "attempts",
  "attempt_answers",
  "attempt_answer_operations",
  "bookmarks",
  "consents",
  "question_reports",
  "editors",
  "exam_settings",
  "notices",
];
// Functions a signed-in student may run, and the two that are internal.
const STUDENT_FUNCTIONS = [
  "start_attempt",
  "get_attempt",
  "save_answers",
  "submit_attempt",
  "list_my_attempts",
  "export_my_data",
  "delete_my_data",
  "delete_my_account",
  "attempt_section_scores",
  "my_activity",
  "list_published_tests",
  "list_practice_sections",
  "get_practice_questions",
  "check_practice_answer",
  "set_bookmark",
  "list_my_bookmarks",
  "list_my_mistakes",
  "list_my_saved_questions",
  "my_section_progress",
  "my_section_timing",
  "record_consent",
  "my_consents",
  "report_question",
  "set_attempt_position",
  "list_my_question_reports",
  // any signed-in person may call these; each refuses a non-editor
  "editor_list_tests",
  "editor_get_test",
  "editor_save_test",
  "editor_set_published",
  "editor_set_practice",
  "editor_delete_test",
  "editor_list_reports",
  "editor_handle_report",
  "editor_list_notices",
  "editor_save_notice",
  "editor_delete_notice",
  "editor_question_stats",
  "get_exam_settings",
];
const INTERNAL_FUNCTIONS = [
  "attempt_finish",
  "attempt_view",
  // server only (service role), see docs/BACKEND-EXPIRY.md
  "expire_overdue_attempts",
  // server only (service role), see docs/BACKEND-REPORTS.md
  "list_question_reports",
  "handle_question_report",
  "editor_require",
  "notice_json",
];
// The only functions a stranger may call: they return published rows.
const PUBLIC_FUNCTIONS = ["list_notices"];
// Trigger functions: nobody calls them, the table's trigger does (box 14).
const TRIGGER_FUNCTIONS = [
  "sheets_cap",
  "consents_no_update",
  "close_practice_on_withdraw",
  "attempts_cap",
  "attempts_not_expired",
];
const CALLS: Record<string, string> = {
  list_practice_sections: `public.list_practice_sections()`,
  get_practice_questions: `public.get_practice_questions(null, 10)`,
  check_practice_answer: `public.check_practice_answer('${NOBODY_ATTEMPT}', 0, 0, null)`,
  editor_list_notices: `public.editor_list_notices()`,
  editor_save_notice: `public.editor_save_notice('{}'::jsonb)`,
  editor_delete_notice: `public.editor_delete_notice('${NOBODY_ATTEMPT}')`,
  editor_question_stats: `public.editor_question_stats('mock-1')`,
  notice_json: `public.notice_json(null::public.notices)`,
  get_exam_settings: `public.get_exam_settings()`,
  editor_delete_test: `public.editor_delete_test('mock-1')`,
  editor_list_tests: `public.editor_list_tests()`,
  editor_get_test: `public.editor_get_test('mock-1')`,
  editor_save_test: `public.editor_save_test('{}'::jsonb)`,
  editor_set_published: `public.editor_set_published('mock-1', true)`,
  editor_set_practice: `public.editor_set_practice('mock-1', true)`,
  editor_list_reports: `public.editor_list_reports()`,
  editor_handle_report: `public.editor_handle_report('${NOBODY_ATTEMPT}', 'seen')`,
  editor_require: `public.editor_require()`,
  start_attempt: `public.start_attempt('mock-1')`,
  get_attempt: `public.get_attempt('${NOBODY_ATTEMPT}')`,
  save_answers: `public.save_answers('${NOBODY_ATTEMPT}', '[]'::jsonb)`,
  submit_attempt: `public.submit_attempt('${NOBODY_ATTEMPT}')`,
  list_my_attempts: `public.list_my_attempts()`,
  export_my_data: `public.export_my_data()`,
  delete_my_data: `public.delete_my_data()`,
  delete_my_account: `public.delete_my_account()`,
  attempt_section_scores: `public.attempt_section_scores('${NOBODY_ATTEMPT}')`,
  my_activity: `public.my_activity()`,
  list_published_tests: `public.list_published_tests()`,
  set_bookmark: `public.set_bookmark('q-0', true)`,
  list_my_bookmarks: `public.list_my_bookmarks()`,
  list_my_mistakes: `public.list_my_mistakes()`,
  list_my_saved_questions: `public.list_my_saved_questions(array['q'])`,
  my_section_progress: `public.my_section_progress()`,
  my_section_timing: `public.my_section_timing()`,
  record_consent: `public.record_consent('terms', 'v1', true)`,
  my_consents: `public.my_consents()`,
  list_my_question_reports: `public.list_my_question_reports()`,
  report_question: `public.report_question('q-0', 'typo')`,
  set_attempt_position: `public.set_attempt_position('${NOBODY_ATTEMPT}', 0)`,
  list_question_reports: `public.list_question_reports()`,
  handle_question_report: `public.handle_question_report('${NOBODY_ATTEMPT}', 'seen')`,
  attempt_view: `public.attempt_view('${NOBODY_ATTEMPT}')`,
  attempt_finish: `public.attempt_finish('${NOBODY_ATTEMPT}')`,
  expire_overdue_attempts: `public.expire_overdue_attempts()`,
};
const OPERATIONS = [
  "select",
  "insert",
  "update",
  "delete",
  "truncate",
] as const;

let db: PGlite;

type Row = Record<string, unknown>;
type Result = { rows: Row[]; affectedRows?: number };

async function run(
  role: "anon" | "authenticated",
  uid: string | null,
  sql: string,
  params: unknown[] = [],
  aal: "aal1" | "aal2" = "aal1",
): Promise<Result> {
  await db.query("select set_config('test.uid', $1, false)", [uid ?? ""]);
  await db.query("select set_config('test.aal', $1, false)", [aal]);
  await db.exec(`set role ${role}`);
  try {
    return await db.query<Row>(sql, params);
  } finally {
    await db.exec("reset role");
  }
}
const anon = (sql: string, params?: unknown[]) =>
  run("anon", null, sql, params);
const student = (uid: string | null) => (sql: string, params?: unknown[]) =>
  run("authenticated", uid, sql, params);
const editor = (uid: string) => (sql: string, params?: unknown[]) =>
  run("authenticated", uid, sql, params, "aal2");
const root = (sql: string, params: unknown[] = []) =>
  db.query<Row>(sql, params);
const count = async (sql: string, params: unknown[] = []) =>
  Number((await root(sql, params)).rows[0]?.n);

// A write is refused when it throws or when it touches no row.
async function refused(attempt: Promise<Result>): Promise<boolean> {
  try {
    return (await attempt).affectedRows === 0;
  } catch {
    return true;
  }
}

function statement(op: (typeof OPERATIONS)[number], table: string): string {
  const column = TABLES[table];
  switch (op) {
    case "select":
      return `select count(*) as n from public.${table}`;
    case "insert":
      return `insert into public.${table} default values`;
    case "update":
      return `update public.${table} set ${column} = ${column}`;
    case "delete":
      return `delete from public.${table}`;
    case "truncate":
      return `truncate public.${table}`;
  }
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
    create function auth.jwt() returns jsonb language sql stable
      as $$ select jsonb_build_object('aal', coalesce(nullif(current_setting('test.aal', true), ''), 'aal1')) $$;
    grant usage on schema auth, public to anon, authenticated;
    grant execute on function auth.uid() to anon, authenticated;
    grant execute on function auth.jwt() to anon, authenticated;
    -- Supabase grants new public tables and functions to these roles; do the
    -- same, so what the migrations revoke or restrict is what is being tested.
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
    truncate public.tests, public.sheets, public.profiles cascade;
    insert into public.tests values ('${TEST}', 'mock-1', 'Mock 1', 90, 1, 0.25, true);
    insert into public.test_questions
      select '${TEST}', n, 'QA-' || n, case when n < 2 then 'verbal' else 'logical' end,
        'stem ' || n, '["a","b","c","d"]' from generate_series(0, 3) n;
    insert into public.answer_keys
      select '${TEST}', n, n, '{"why":"secret"}' from generate_series(0, 3) n;
    insert into public.sheets (user_id, at_ms, score, total)
      values ('${ALICE}', 1, 5, 10), ('${BOB}', 2, 7, 10);
    insert into public.profiles (user_id, exam_date, exam_date_at)
      values ('${ALICE}', '2027-05-30', 1000), ('${BOB}', '2027-06-01', 2000);
  `);
});

describe("catalog guards: nothing new can slip through", () => {
  it("covers every table in public (add a new table to TABLES and the matrix)", async () => {
    const { rows } = await root(`
      select c.relname as name from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind in ('r', 'p')
      order by 1`);
    expect(rows.map((r) => r.name)).toEqual(Object.keys(TABLES).sort());
  });

  it("has row level security on for every table", async () => {
    const { rows } = await root(`
      select c.relname as name from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relrowsecurity`);
    expect(rows).toEqual([]);
  });

  it("has no view or materialized view, which would skip row level security", async () => {
    const { rows } = await root(`
      select c.relname as name from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind in ('v', 'm')`);
    expect(rows).toEqual([]);
  });

  it("has no policy for anon or for everyone", async () => {
    const { rows } = await root(`
      select tablename, policyname, roles::text as roles from pg_policies
      where schemaname = 'public'
        and (roles && array['anon', 'public']::name[] or cardinality(roles) = 0)`);
    expect(rows).toEqual([]);
  });

  it("has no policy that is simply true", async () => {
    const { rows } = await root(`
      select tablename, policyname, qual, with_check from pg_policies
      where schemaname = 'public'`);
    const open = (text: unknown) =>
      typeof text === "string" && /^[\s(]*true[\s)]*$/i.test(text);
    expect(rows.filter((r) => open(r.qual) || open(r.with_check))).toEqual([]);
  });

  it("ties every policy to the signed-in person", async () => {
    const { rows } = await root(`
      select tablename, policyname, coalesce(qual, '') || ' ' || coalesce(with_check, '') as rule
      from pg_policies where schemaname = 'public'`);
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.filter((r) => !/auth\.uid\(\)/.test(String(r.rule)))).toEqual(
      [],
    );
  });

  it("gives anon no table privilege at all", async () => {
    const { rows } = await root(`
      select c.relname as name, p.priv from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      cross join unnest(array['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER']) as p(priv)
      where n.nspname = 'public' and c.relkind in ('r', 'p')
        and has_table_privilege('anon', c.oid, p.priv)`);
    expect(rows).toEqual([]);
  });

  it("never lets a signed-in role truncate, reference or add triggers (row level security does not cover them)", async () => {
    const { rows } = await root(`
      select c.relname as name, p.priv from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      cross join unnest(array['TRUNCATE','REFERENCES','TRIGGER']) as p(priv)
      where n.nspname = 'public' and c.relkind in ('r', 'p')
        and has_table_privilege('authenticated', c.oid, p.priv)`);
    expect(rows).toEqual([]);
  });

  it("grants a signed-in role a command only where a policy exists for it", async () => {
    const { rows: grants } = await root(`
      select c.relname as name, p.priv from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      cross join unnest(array['SELECT','INSERT','UPDATE','DELETE']) as p(priv)
      where n.nspname = 'public' and c.relkind in ('r', 'p')
        and has_table_privilege('authenticated', c.oid, p.priv)`);
    const { rows: policies } = await root(`
      select tablename as name, upper(cmd) as cmd from pg_policies
      where schemaname = 'public' and roles @> array['authenticated']::name[]`);
    const allowed = new Set(
      policies.flatMap((p) =>
        p.cmd === "ALL"
          ? ["SELECT", "INSERT", "UPDATE", "DELETE"].map(
              (cmd) => `${String(p.name)}:${cmd}`,
            )
          : [`${String(p.name)}:${String(p.cmd)}`],
      ),
    );
    const orphan = grants
      .map((g) => `${String(g.name)}:${String(g.priv)}`)
      .filter((key) => !allowed.has(key));
    expect(orphan).toEqual([]);
  });

  it.each(SERVER_ONLY)(
    "keeps %s closed to every browser role",
    async (table) => {
      const { rows } = await root(
        `select r.role, p.priv from (values ('anon'), ('authenticated')) as r(role)
       cross join unnest(array['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER']) as p(priv)
       where has_table_privilege(r.role, $1, p.priv)`,
        [`public.${table}`],
      );
      expect(rows).toEqual([]);
      expect(
        await count(
          "select count(*) as n from pg_policies where schemaname = 'public' and tablename = $1",
          [table],
        ),
      ).toBe(0);
    },
  );

  it("covers every function in public", async () => {
    const { rows } = await root(`
      select p.proname as name from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public'
        and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
      order by 1`);
    expect(rows.map((r) => r.name)).toEqual(
      [
        ...STUDENT_FUNCTIONS,
        ...INTERNAL_FUNCTIONS,
        ...PUBLIC_FUNCTIONS,
        ...TRIGGER_FUNCTIONS,
      ].sort(),
    );
  });

  it("lets anon run only the public list, and a student only the listed ones", async () => {
    const { rows } = await root(`
      select p.proname as name,
        has_function_privilege('anon', p.oid, 'EXECUTE') as anon_runs,
        has_function_privilege('authenticated', p.oid, 'EXECUTE') as student_runs
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public'
        and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')`);
    expect(rows.filter((r) => r.anon_runs).map((r) => r.name)).toEqual(
      PUBLIC_FUNCTIONS,
    );
    expect(
      rows
        .filter((r) => r.student_runs)
        .map((r) => r.name as string)
        .sort(),
    ).toEqual([...STUDENT_FUNCTIONS, ...PUBLIC_FUNCTIONS].sort());
  });

  it("pins search_path on every security definer function", async () => {
    const { rows } = await root(`
      select p.proname as name, p.prosecdef as definer, p.proconfig::text as config
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public'
        and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')`);
    expect(rows.length).toBeGreaterThan(0);
    expect(
      rows.filter(
        (r) => r.definer && !/search_path/.test(String(r.config ?? "")),
      ),
    ).toEqual([]);
  });

  it("does not let a browser role create objects in public", async () => {
    const { rows } = await root(`
      select r.role from (values ('anon'), ('authenticated')) as r(role)
      where has_schema_privilege(r.role, 'public', 'CREATE')`);
    expect(rows).toEqual([]);
  });
});

describe("anon, a stranger with no sign-in", () => {
  const cases = Object.keys(TABLES).flatMap((table) =>
    OPERATIONS.map((op) => [table, op] as const),
  );
  it.each(cases)("cannot %s ... %s", async (table, op) => {
    await expect(anon(statement(op, table))).rejects.toThrow(
      /permission denied/,
    );
  });
  it.each(Object.keys(CALLS))("cannot run %s", async (fn) => {
    await expect(anon(`select ${CALLS[fn]} as out`)).rejects.toThrow(
      /permission denied/,
    );
  });
  it("leaves every table as it was", async () => {
    expect(await count("select count(*) as n from public.sheets")).toBe(2);
    expect(await count("select count(*) as n from public.profiles")).toBe(2);
    expect(await count("select count(*) as n from public.answer_keys")).toBe(4);
  });
});

describe("a signed-in role with no user behind it", () => {
  const nobody = student(null);
  it("sees no sheet and no profile", async () => {
    expect((await nobody("select * from public.sheets")).rows).toEqual([]);
    expect((await nobody("select * from public.profiles")).rows).toEqual([]);
  });
  it("cannot add a sheet or a profile", async () => {
    await expect(
      nobody(
        "insert into public.sheets (at_ms, score, total) values (3, 1, 1)",
      ),
    ).rejects.toThrow();
    await expect(
      nobody("insert into public.profiles (exam_date_at) values (1)"),
    ).rejects.toThrow();
  });
  it.each(STUDENT_FUNCTIONS)("is told to sign in by %s", async (fn) => {
    await expect(nobody(`select ${CALLS[fn]} as out`)).rejects.toThrow(
      /not_signed_in/,
    );
  });
});

describe("sheets: student A against student B", () => {
  const alice = student(ALICE);
  it("sees only their own sheets", async () => {
    const { rows } = await alice("select user_id from public.sheets");
    expect(rows).toEqual([{ user_id: ALICE }]);
  });
  it("cannot read B's sheet even by naming it", async () => {
    const { rows } = await alice(
      "select * from public.sheets where user_id = $1",
      [BOB],
    );
    expect(rows).toEqual([]);
  });
  it("can add a sheet for themselves, with or without naming themselves", async () => {
    await alice(
      "insert into public.sheets (at_ms, score, total) values (3, 1, 1)",
    );
    await alice(
      "insert into public.sheets (user_id, at_ms, score, total) values ($1, 4, 1, 1)",
      [ALICE],
    );
    expect(
      await count(
        "select count(*) as n from public.sheets where user_id = $1",
        [ALICE],
      ),
    ).toBe(3);
  });
  it("cannot add a sheet in B's name", async () => {
    await expect(
      alice(
        "insert into public.sheets (user_id, at_ms, score, total) values ($1, 9, 1, 1)",
        [BOB],
      ),
    ).rejects.toThrow(/row-level security/);
  });
  it("cannot change a sheet, theirs or B's", async () => {
    expect(await refused(alice("update public.sheets set score = 999"))).toBe(
      true,
    );
    expect(
      await count("select count(*) as n from public.sheets where score = 999"),
    ).toBe(0);
  });
  it("cannot hand a sheet to B", async () => {
    expect(
      await refused(
        alice("update public.sheets set user_id = $1 where user_id = $2", [
          BOB,
          ALICE,
        ]),
      ),
    ).toBe(true);
    expect(
      await count(
        "select count(*) as n from public.sheets where user_id = $1",
        [ALICE],
      ),
    ).toBe(1);
  });
  it("can delete their own sheet but not B's", async () => {
    expect(
      await refused(
        alice("delete from public.sheets where user_id = $1", [BOB]),
      ),
    ).toBe(true);
    expect(
      await count(
        "select count(*) as n from public.sheets where user_id = $1",
        [BOB],
      ),
    ).toBe(1);
    await alice("delete from public.sheets where user_id = $1", [ALICE]);
    expect(
      await count(
        "select count(*) as n from public.sheets where user_id = $1",
        [ALICE],
      ),
    ).toBe(0);
  });
  it("cannot empty the table", async () => {
    await expect(alice("truncate public.sheets")).rejects.toThrow(
      /permission denied/,
    );
    expect(await count("select count(*) as n from public.sheets")).toBe(2);
  });
});

describe("profiles: student A against student B", () => {
  const alice = student(ALICE);
  it("sees only their own profile", async () => {
    const { rows } = await alice("select user_id from public.profiles");
    expect(rows).toEqual([{ user_id: ALICE }]);
  });
  it("cannot read B's profile even by naming it", async () => {
    const { rows } = await alice(
      "select * from public.profiles where user_id = $1",
      [BOB],
    );
    expect(rows).toEqual([]);
  });
  it("can change their own exam date", async () => {
    const result = await alice(
      "update public.profiles set exam_date_at = 5000 where user_id = $1",
      [ALICE],
    );
    expect(result.affectedRows).toBe(1);
  });
  it("cannot change B's profile", async () => {
    expect(
      await refused(
        alice(
          "update public.profiles set exam_date_at = 99 where user_id = $1",
          [BOB],
        ),
      ),
    ).toBe(true);
    expect(
      await count(
        "select exam_date_at as n from public.profiles where user_id = $1",
        [BOB],
      ),
    ).toBe(2000);
  });
  it("cannot move their profile onto B", async () => {
    await expect(
      alice("update public.profiles set user_id = $1 where user_id = $2", [
        BOB,
        ALICE,
      ]),
    ).rejects.toThrow();
  });
  it("cannot add a profile in B's name", async () => {
    await root("delete from public.profiles where user_id = $1", [BOB]);
    await expect(
      alice(
        "insert into public.profiles (user_id, exam_date_at) values ($1, 1)",
        [BOB],
      ),
    ).rejects.toThrow(/row-level security/);
  });
  it("cannot delete B's profile", async () => {
    expect(
      await refused(
        alice("delete from public.profiles where user_id = $1", [BOB]),
      ),
    ).toBe(true);
    expect(
      await count(
        "select count(*) as n from public.profiles where user_id = $1",
        [BOB],
      ),
    ).toBe(1);
  });
  it("cannot empty the table", async () => {
    await expect(alice("truncate public.profiles")).rejects.toThrow(
      /permission denied/,
    );
    expect(await count("select count(*) as n from public.profiles")).toBe(2);
  });
});

describe("test and attempt tables: closed to a signed-in student too", () => {
  const alice = student(ALICE);
  const cases = SERVER_ONLY.flatMap((table) =>
    OPERATIONS.map((op) => [table, op] as const),
  );
  it.each(cases)("cannot %s ... %s", async (table, op) => {
    await expect(alice(statement(op, table))).rejects.toThrow(
      /permission denied/,
    );
  });
  it.each(INTERNAL_FUNCTIONS)("cannot run %s", async (fn) => {
    await expect(alice(`select ${CALLS[fn]} as out`)).rejects.toThrow(
      /permission denied/,
    );
  });
  it("leaves the keys and the questions as they were", async () => {
    expect(await count("select count(*) as n from public.answer_keys")).toBe(4);
    expect(await count("select count(*) as n from public.test_questions")).toBe(
      4,
    );
    expect(await count("select count(*) as n from public.tests")).toBe(1);
  });
});

describe("editor functions require a second factor", () => {
  it("routes every editor RPC through the shared authorization gate", async () => {
    const rows = await root(
      `select p.proname as name, p.prosrc as body
       from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public'
         and p.proname like 'editor_%'
         and p.proname <> 'editor_require'`,
    );
    expect(rows.rows.length).toBeGreaterThan(0);
    expect(
      rows.rows.filter((row) => !String(row.body).includes("editor_require")),
    ).toEqual([]);
  });

  it("refuses an editor at AAL1 and permits the same editor at AAL2", async () => {
    await root("insert into public.editors (user_id) values ($1)", [ALICE]);
    await expect(
      student(ALICE)("select public.editor_list_tests() as out"),
    ).rejects.toThrow("editor_mfa_required");
    await expect(
      editor(ALICE)("select public.editor_list_tests() as out"),
    ).resolves.toBeDefined();
  });
});

describe("student data functions remain AAL1", () => {
  it("does not require MFA for a student's own progress data", async () => {
    await expect(
      student(ALICE)("select public.my_section_progress() as out"),
    ).resolves.toBeDefined();
  });
});

describe("student A's attempt against student B", () => {
  const alice = student(ALICE);
  const bob = student(BOB);
  const startAs = async (who: typeof alice) =>
    (await who("select public.start_attempt('mock-1') as out")).rows[0]
      ?.out as { id: string; status: string; questions: Row[] };

  it("is invisible to B through every function", async () => {
    const { id } = await startAs(alice);
    const calls = [
      "select public.get_attempt($1) as out",
      "select public.submit_attempt($1) as out",
      'select public.save_answers($1, \'[{"position":0,"chosen":1,"seq":1,"flagged":false,"baseRevision":0,"clientId":"30000000-0000-4000-8000-000000000013","operationId":"90000000-0000-4000-8000-000000000001"}]\'::jsonb) as out',
    ];
    for (const sql of calls)
      await expect(bob(sql, [id])).rejects.toThrow(/not_found/);
    const { rows } = await alice("select public.get_attempt($1) as out", [id]);
    expect((rows[0]?.out as { status: string }).status).toBe("in_progress");
  });
  it("gives B a separate attempt of their own when B starts the same test", async () => {
    const mine = await startAs(alice);
    const theirs = await startAs(bob);
    expect(theirs.id).not.toBe(mine.id);
    expect(
      await count(
        "select count(distinct user_id) as n from public.attempts where test_id = $1",
        [TEST],
      ),
    ).toBe(2);
  });
  it("cannot be graded or ended early by B", async () => {
    const { id } = await startAs(alice);
    await expect(
      bob("select public.submit_attempt($1) as out", [id]),
    ).rejects.toThrow(/not_found/);
    expect(
      await count(
        "select count(*) as n from public.attempts where id = $1 and status = 'in_progress'",
        [id],
      ),
    ).toBe(1);
  });
  it("keeps B's answers out of A's attempt", async () => {
    const mine = await startAs(alice);
    const theirs = await startAs(bob);
    await bob(
      'select public.save_answers($1, \'[{"position":0,"chosen":3,"seq":1,"flagged":false,"baseRevision":0,"clientId":"30000000-0000-4000-8000-000000000014","operationId":"90000000-0000-4000-8000-000000000002"}]\'::jsonb) as out',
      [theirs.id],
    );
    const { rows } = await alice("select public.get_attempt($1) as out", [
      mine.id,
    ]);
    const view = rows[0]?.out as { questions: Row[] };
    expect(view.questions[0]?.chosen).toBeNull();
  });
});

describe("answer keys never reach a student before the attempt is over", () => {
  const alice = student(ALICE);
  const leak = /secret|"correct"|explanation/;
  const start = async () =>
    (await alice("select public.start_attempt('mock-1') as out")).rows[0]
      ?.out as { id: string };

  it("hides them when the attempt starts, resumes and is read", async () => {
    const first = await start();
    expect(JSON.stringify(first)).not.toMatch(leak);
    const again = await start();
    expect(again.id).toBe(first.id);
    expect(JSON.stringify(again)).not.toMatch(leak);
    const { rows } = await alice("select public.get_attempt($1) as out", [
      first.id,
    ]);
    expect(JSON.stringify(rows[0]?.out)).not.toMatch(leak);
  });
  it("hides them in what a save returns", async () => {
    const { id } = await start();
    const { rows } = await alice(
      'select public.save_answers($1, \'[{"position":0,"chosen":0,"seq":1,"flagged":false,"baseRevision":0,"clientId":"30000000-0000-4000-8000-000000000015","operationId":"90000000-0000-4000-8000-000000000003"}]\'::jsonb) as out',
      [id],
    );
    expect(JSON.stringify(rows[0]?.out)).not.toMatch(leak);
  });
  it("hides them from a second attempt that has just begun", async () => {
    const old = await start();
    await alice("select public.submit_attempt($1) as out", [old.id]);
    const fresh = await start();
    expect(fresh.id).not.toBe(old.id);
    expect(JSON.stringify(fresh)).not.toMatch(leak);
  });
  it("hides them from a fresh attempt that replaces an expired one", async () => {
    const old = await start();
    await root(
      "update public.attempts set ends_at = now() - interval '1 hour' where id = $1",
      [old.id],
    );
    const fresh = await start();
    expect(fresh.id).not.toBe(old.id);
    expect(JSON.stringify(fresh)).not.toMatch(leak);
  });
  it("shows them only after the attempt is submitted", async () => {
    const { id } = await start();
    const { rows } = await alice("select public.submit_attempt($1) as out", [
      id,
    ]);
    const done = rows[0]?.out as { status: string; questions: Row[] };
    expect(done.status).toBe("submitted");
    expect(done.questions[2]).toMatchObject({
      correct: 2,
      explanation: { why: "secret" },
    });
  });
  it("shows them to B only for B's own finished attempt", async () => {
    const mine = await start();
    await alice("select public.submit_attempt($1) as out", [mine.id]);
    await expect(
      student(BOB)("select public.get_attempt($1) as out", [mine.id]),
    ).rejects.toThrow(/not_found/);
    const theirs = (
      await student(BOB)("select public.start_attempt('mock-1') as out")
    ).rows[0]?.out;
    expect(JSON.stringify(theirs)).not.toMatch(leak);
  });
});
