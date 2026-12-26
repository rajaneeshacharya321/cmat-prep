// @vitest-environment node
// One signed-in student, from the test list to closing the account, through the
// real route handlers and the real SQL (t395). Database tests call the functions
// directly and route tests use a fake client, so only this one notices a route
// that sends the wrong function or argument name. PGlite stands in for Supabase:
// every migration runs, and rpc() calls by named arguments as `authenticated`.
// It does not stand in for PostgREST or the sign-in service.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { POST as closeAccount } from "@/app/api/account/close/route";
import { POST as deleteData } from "@/app/api/account/delete/route";
import {
  GET as readTest,
  POST as changeTest,
} from "@/app/api/editor/tests/[slug]/route";
import {
  GET as editorTests,
  POST as saveTest,
} from "@/app/api/editor/tests/route";
import {
  GET as editorNotices,
  POST as changeNotice,
} from "@/app/api/editor/notices/route";
import {
  GET as reports,
  POST as handleReport,
} from "@/app/api/editor/reports/route";
import { GET as stats } from "@/app/api/editor/stats/[slug]/route";
import { GET as exportData } from "@/app/api/account/export/route";
import { GET as activity } from "@/app/api/activity/route";
import { POST as saveAnswers } from "@/app/api/attempts/[id]/answers/route";
import { GET as readAttempt } from "@/app/api/attempts/[id]/route";
import { POST as submit } from "@/app/api/attempts/[id]/submit/route";
import { GET as history } from "@/app/api/attempts/history/route";
import { POST as start } from "@/app/api/attempts/route";
import { GET as savedTexts } from "@/app/api/bookmarks/texts/route";
import { GET as bookmarks, POST as bookmark } from "@/app/api/bookmarks/route";
import { GET as consents, POST as consent } from "@/app/api/consents/route";
import { GET as mistakes } from "@/app/api/mistakes/route";
import { GET as notices } from "@/app/api/notices/route";
import { GET as progress } from "@/app/api/progress/route";
import { POST as report } from "@/app/api/reports/route";
import { GET as tests } from "@/app/api/tests/route";

const session = vi.hoisted(() => ({
  client: null as unknown,
}));
vi.mock("@/lib/supabase/server", () => ({
  createServerAuthClient: async () => session.client,
}));

const STUDENT = "00000000-0000-0000-0000-00000000000a";
const CLIENT = "30000000-0000-4000-8000-000000000011";
const folder = fileURLToPath(
  new URL("../../../supabase/migrations/", import.meta.url),
);

let db: PGlite;
let signedIn = true;
let assurance: "aal1" | "aal2" = "aal1";

type Signature = { names: string[]; types: string[]; rows: boolean };

async function signature(name: string): Promise<Signature | null> {
  const { rows } = await db.query<Signature>(
    `select coalesce(p.proargnames, '{}') as names,
       array(select format_type(t, null) from unnest(p.proargtypes) t) as types,
       (p.proretset or p.prorettype = 'record'::regtype) as rows
     from pg_proc p where p.pronamespace = 'public'::regnamespace
       and p.proname = $1`,
    [name],
  );
  return rows[0] ?? null;
}

// Dates come back from PostgREST as text, so they do here too.
const asJson = <T>(value: T): T => JSON.parse(JSON.stringify(value ?? null));

async function rpc(name: string, args: Record<string, unknown> = {}) {
  const found = await signature(name);
  const given = Object.keys(args).filter((key) => args[key] !== undefined);
  if (!found || given.some((key) => !found.names.includes(key))) {
    return {
      data: null,
      error: { code: "PGRST202", message: `no function ${name}(${given})` },
    };
  }
  const values: unknown[] = [];
  const list = given.map((key, i) => {
    const type = found.types[found.names.indexOf(key)]!;
    const value = args[key];
    values.push(
      /json/.test(type) && value !== null ? JSON.stringify(value) : value,
    );
    return `${key} => $${i + 1}::${type}`;
  });
  const call = `public.${name}(${list.join(", ")})`;
  await db.query("select set_config('test.uid', $1, false)", [
    signedIn ? STUDENT : "",
  ]);
  await db.query("select set_config('test.aal', $1, false)", [assurance]);
  await db.exec(`set role ${signedIn ? "authenticated" : "anon"}`);
  try {
    const { rows } = await db.query<Record<string, unknown>>(
      found.rows ? `select * from ${call}` : `select ${call} as out`,
      values,
    );
    return { data: asJson(found.rows ? rows : rows[0]?.out), error: null };
  } catch (error) {
    const { code, message } = error as { code?: string; message: string };
    return { data: null, error: { code, message } };
  } finally {
    await db.exec("reset role");
  }
}

beforeAll(async () => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://journey.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_journey");
  session.client = { rpc, auth: { signOut: async () => ({ error: null }) } };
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
    alter default privileges in schema public grant all on tables to anon, authenticated;
    alter default privileges in schema public grant execute on functions to anon, authenticated;
    insert into auth.users values ('${STUDENT}');
  `);
  for (const name of readdirSync(folder)
    .filter((file) => file.endsWith(".sql"))
    .sort()) {
    await db.exec(readFileSync(join(folder, name), "utf8"));
  }
  await db.exec(`
    insert into public.tests (id, slug, title, duration_minutes, marks_per_correct, marks_lost_per_wrong, published)
    values ('10000000-0000-0000-0000-000000000001', 'mock-1', 'Mock 1', 90, 1, 0.25, true);
    insert into public.test_questions (test_id, position, question_id, section, stem, options, kind, unit)
    values
      ('10000000-0000-0000-0000-000000000001', 0, 'q-0', 'Verbal', 'First', '["a","b","c","d"]'::jsonb, 'choice', null),
      ('10000000-0000-0000-0000-000000000001', 1, 'q-1', 'Quant', 'Second', '[]'::jsonb, 'numeric', 'm');
    insert into public.answer_keys (test_id, position, correct, correct_number, tolerance, explanation)
    values
      ('10000000-0000-0000-0000-000000000001', 0, 2, null, 0, '"why"'::jsonb),
      ('10000000-0000-0000-0000-000000000001', 1, null, 7, 0.5, '"why"'::jsonb);
  `);
}, 120_000);

afterAll(async () => {
  vi.unstubAllEnvs();
  await db?.close();
});

const url = (path: string) => `http://localhost${path}`;
const get = (path: string) => new Request(url(path));
const post = (path: string, body: unknown = {}) =>
  new Request(url(path), { method: "POST", body: JSON.stringify(body) });
const withId = (id: string) => ({ params: Promise.resolve({ id }) });

// The body of a 200, or a failure that shows what the route said instead.
async function ok(reply: Promise<Response>, step = "") {
  const response = await reply;
  const body = await response.json();
  expect({ step, status: response.status, body }).toMatchObject({
    status: 200,
  });
  return body;
}

describe("a signed-in student's journey", () => {
  let id = "";

  it("lists the tests and takes one", async () => {
    expect(JSON.stringify(await ok(tests(get("/api/tests"))))).toContain(
      "mock-1",
    );
    const attempt = await ok(start(post("/api/attempts", { test: "mock-1" })));
    id = attempt.id;
    expect(attempt).toMatchObject({ status: "in_progress", result: null });
    const saved = await ok(
      saveAnswers(
        post(`/api/attempts/${id}/answers`, {
          answers: [
            {
              position: 0,
              chosen: 1,
              flagged: true,
              seq: 1,
              secondsSpent: 4,
              baseRevision: 0,
              clientId: CLIENT,
              operationId: "80000000-0000-4000-8000-000000000001",
            },
            {
              position: 1,
              chosen: null,
              number: 7,
              flagged: false,
              seq: 2,
              baseRevision: 0,
              clientId: CLIENT,
              operationId: "80000000-0000-4000-8000-000000000002",
            },
          ],
        }),
        withId(id),
      ),
    );
    expect(saved).toMatchObject({ saved: true });
    const open = await ok(readAttempt(get(`/api/attempts/${id}`), withId(id)));
    expect(open.questions[0]).toMatchObject({ chosen: 1, flagged: true });
    const done = await ok(
      submit(post(`/api/attempts/${id}/submit`), withId(id)),
    );
    expect(done.result).toMatchObject({ correct: 1, wrong: 1 });
  });

  it("finds the attempt in every place that reads it", async () => {
    for (const [route, path] of [
      [history, "/api/attempts/history"],
      [activity, "/api/activity?days=30"],
      [progress, "/api/progress"],
      [mistakes, "/api/mistakes"],
      [notices, "/api/notices"],
    ] as const) {
      await ok(route(get(path)));
    }
    expect(
      (await ok(history(get("/api/attempts/history")))).items,
    ).toHaveLength(1);
    expect(JSON.stringify(await ok(mistakes(get("/api/mistakes"))))).toContain(
      "First",
    );
  });

  it("saves a question, records a consent and sends a report", async () => {
    await ok(bookmark(post("/api/bookmarks", { questionId: "q-0", on: true })));
    expect(
      JSON.stringify(await ok(bookmarks(get("/api/bookmarks")))),
    ).toContain("q-0");
    const texts = await ok(savedTexts(get("/api/bookmarks/texts?id=q-0")));
    expect(JSON.stringify(texts)).toContain("First");
    await ok(
      consent(
        post("/api/consents", {
          kind: "analytics",
          version: "v1",
          accepted: false,
        }),
      ),
    );
    expect((await ok(consents(get("/api/consents")))).items).toHaveLength(1);
    const sent = await report(
      post("/api/reports", { questionId: "q-0", kind: "typo" }),
    );
    expect(sent.status).toBe(201);
  });

  it("exports, deletes and closes the account", async () => {
    const file = await exportData(get("/api/account/export"));
    expect(file.status).toBe(200);
    expect(await file.text()).toContain("q-0");
    await ok(
      deleteData(post("/api/account/delete", { confirm: "delete my data" })),
    );
    expect((await ok(history(get("/api/attempts/history")))).items).toEqual([]);
    await ok(
      closeAccount(post("/api/account/close", { confirm: "close my account" })),
    );
    const left = await db.query("select id from auth.users");
    expect(left.rows).toEqual([]);
  });

  it("is turned away once signed out", async () => {
    signedIn = false;
    for (const reply of [
      history(get("/api/attempts/history")),
      exportData(get("/api/account/export")),
      start(post("/api/attempts", { test: "mock-1" })),
    ]) {
      expect((await reply).status).toBe(401);
    }
  });
});

describe("an editor's journey", () => {
  const withSlug = { params: Promise.resolve({ slug: "ed-1" }) };

  it("is closed to a student who is not an editor", async () => {
    signedIn = true;
    await db.exec(`insert into auth.users values ('${STUDENT}')`);
    expect((await editorTests(get("/api/editor/tests"))).status).toBe(403);
  });

  it("writes, publishes, reviews and removes a test", async () => {
    assurance = "aal2";
    await db.exec(`insert into public.editors values ('${STUDENT}')`);
    const test = {
      slug: "ed-1",
      title: "Editor test",
      durationMinutes: 10,
      marksPerCorrect: 1,
      questions: [
        {
          questionId: "e-1",
          section: "Verbal",
          stem: "Pick one",
          options: ["a", "b", "c", "d"],
          correct: 0,
          explanation: "why",
        },
      ],
    };
    await ok(saveTest(post("/api/editor/tests", test)), "save");
    await ok(readTest(get("/api/editor/tests/ed-1"), withSlug), "read");
    const publish = (published: boolean) =>
      changeTest(post("/api/editor/tests/ed-1", { published }), withSlug);
    await ok(publish(true), "publish");
    expect(JSON.stringify(await ok(tests(get("/api/tests"))))).toContain(
      "ed-1",
    );
    await ok(stats(get("/api/editor/stats/ed-1"), withSlug), "stats");
    await ok(publish(false), "withdraw");
    await ok(
      changeTest(post("/api/editor/tests/ed-1", { delete: true }), withSlug),
      "delete",
    );
    expect(
      JSON.stringify(await ok(editorTests(get("/api/editor/tests")))),
    ).not.toContain("ed-1");
  });

  it("handles a question report", async () => {
    assurance = "aal2";
    await db.exec(`insert into public.question_reports (user_id, question_id, kind)
      values ('${STUDENT}', 'q-0', 'typo')`);
    const open = await ok(reports(get("/api/editor/reports")), "reports");
    const list = Array.isArray(open) ? open : open.items;
    await ok(
      handleReport(
        post("/api/editor/reports", { id: list[0].id, status: "fixed" }),
      ),
      "handle",
    );
  });

  it("publishes a notice that visitors see, then removes it", async () => {
    assurance = "aal2";
    const saved = await ok(
      changeNotice(
        post("/api/editor/notices", {
          title: "Journey notice",
          sourceUrl: "https://example.org/notice",
          publishedOn: "2026-01-01",
          checkedOn: "2026-01-02",
          eventOn: null,
          published: true,
        }),
      ),
      "notice",
    );
    signedIn = false;
    expect(JSON.stringify(await ok(notices(get("/api/notices"))))).toContain(
      "Journey notice",
    );
    signedIn = true;
    await ok(editorNotices(get("/api/editor/notices")), "all notices");
    await ok(
      changeNotice(post("/api/editor/notices", { delete: saved.id })),
      "remove",
    );
  });
});
