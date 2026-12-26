// @vitest-environment node
// Every browser client against the real route it calls, over the real SQL. A
// client's own test and its route's test can each pass while the two disagree:
// the client sent {slug} to a route that reads {test}, so no student could
// start a test. Nothing here fakes a route or a database answer.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import * as account from "./account-client";
import { fetchActivity } from "./activity-client";
import { createAttemptClient } from "./attempt-client";
import { loadBookmarks, toggleBookmark } from "./bookmark-client";
import { loadConsents, saveConsent } from "./consents-client";
import { fetchReports, markReport } from "./editor-client";
import * as editorTests from "./editor-tests-client";
import { fetchHistory } from "./history-client";
import { fetchMistakes } from "./mistakes-client";
import * as notices from "./notices-client";
import { fetchProgress } from "./progress-client";
import { sendReport } from "./report-client";
import { fetchSavedQuestions } from "./saved-questions-client";
import { fetchStats } from "./stats-client";

const session = vi.hoisted(() => ({ client: null as unknown }));
vi.mock("@/lib/supabase/server", () => ({
  createServerAuthClient: async () => session.client,
}));

const STUDENT = "00000000-0000-0000-0000-00000000000a";
const EDITOR = "00000000-0000-0000-0000-00000000000e";
const folder = fileURLToPath(
  new URL("../../../supabase/migrations/", import.meta.url),
);
const app = fileURLToPath(new URL("../app", import.meta.url));

let db: PGlite;
const signedIn = true;
let who = STUDENT;
let assurance = "aal1";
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
    signedIn ? who : "",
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
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://clients.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_clients");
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
    insert into auth.users values ('${EDITOR}');
    insert into public.editors (user_id) values ('${EDITOR}');
  `);
}, 120_000);

afterAll(async () => {
  vi.unstubAllEnvs();
  await db?.close();
});

// The route file that serves a path, filling [slug] and [id] folders.
async function route(pathname: string) {
  let dir = app;
  const params: Record<string, string> = {};
  for (const part of pathname.split("/").filter(Boolean)) {
    const names = readdirSync(dir);
    if (names.includes(part)) dir = join(dir, part);
    else {
      const dynamic = names.find((name) => name.startsWith("["));
      if (!dynamic) throw new Error(`no route for ${pathname}`);
      params[dynamic.slice(1, -1)] = part;
      dir = join(dir, dynamic);
    }
  }
  const file = `${dir.replaceAll("\\", "/")}/route.ts`;
  return { handlers: await import(/* @vite-ignore */ file), params };
}

const send = async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = new URL(String(input), "https://cmat.test");
  const { handlers, params } = await route(url.pathname);
  const request = new Request(url, {
    method: init?.method,
    body: init?.body,
    headers: init?.headers,
  });
  return handlers[init?.method ?? "GET"](request, {
    params: Promise.resolve(params),
  }) as Promise<Response>;
};

const asEditor = () => {
  who = EDITOR;
  assurance = "aal2";
};
const asStudent = () => {
  who = STUDENT;
  assurance = "aal1";
};
const accepted = async (step: string, work: Promise<unknown>) => {
  const result = await work;
  expect({ step, result }).toMatchObject({ result: { ok: true } });
  return result;
};

const test = {
  slug: "ct-1",
  title: "Client test",
  durationMinutes: 30,
  marksPerCorrect: 1,
  marksLostPerWrong: 0,
  questions: [
    {
      questionId: "ct-q1",
      section: "Verbal",
      stem: "First",
      options: ["a", "b", "c", "d"],
      correct: 1,
      explanation: "because",
    },
  ],
};

describe("each browser client and its route agree", () => {
  it("editor saves and publishes a test and a notice", async () => {
    asEditor();
    await accepted(
      "save test",
      editorTests.saveEditorTest(JSON.stringify(test), send),
    );
    await accepted("list tests", editorTests.fetchEditorTests(send));
    await accepted("read test", editorTests.fetchEditorTest("ct-1", send));
    await accepted("publish", editorTests.setTestPublished("ct-1", true, send));
    await accepted(
      "save notice",
      notices.saveNotice(
        {
          title: "Forms open",
          sourceUrl: "https://example.org/n",
          publishedOn: "2026-12-01",
          checkedOn: "2026-12-20",
          published: true,
        },
        send,
      ),
    );
    await accepted("public notices", notices.fetchNotices(send));
    await accepted("editor notices", notices.fetchEditorNotices(send));
  });

  it("student takes the test and uses every account feature", async () => {
    asStudent();
    const client = createAttemptClient({ fetch: send });
    await client.start("ct-1");
    client.answer(0, 0, false);
    expect(await client.flush()).toBe(true);
    await client.setPosition(0);
    await client.refresh();
    const done = await client.submit();
    expect(done.status).not.toBe("in_progress");

    await accepted("history", fetchHistory({}, send).then(wrap));
    await accepted("activity", fetchActivity({ days: 30 }, send).then(wrap));
    await accepted("progress", fetchProgress(send).then(wrap));
    await accepted("mistakes", fetchMistakes(0, send).then(wrap));
    await accepted("bookmark", toggleBookmark("ct-q1", true, send));
    await accepted("bookmarks", loadBookmarks(null, send));
    await accepted(
      "saved texts",
      fetchSavedQuestions(["ct-q1"], send).then(wrap),
    );
    await accepted("consent", saveConsent("terms", "2026-12-01", true, send));
    await accepted("consents", loadConsents(send));
    await accepted(
      "report",
      sendReport(
        { questionId: "ct-q1", kind: "wrong_answer", note: "check" },
        send,
      ),
    );
    await accepted("download", account.downloadMyData(send));
  });

  it("editor reads the report and the figures", async () => {
    asEditor();
    const queue = (await accepted("reports", fetchReports("open", send))) as {
      value: { items: { id: string }[] };
    };
    await accepted("mark", markReport(queue.value.items[0]!.id, "fixed", send));
    await accepted("stats", fetchStats("ct-1", send).then(wrap));
  });

  it("student deletes their data and closes the account", async () => {
    asStudent();
    const storage = () => ({ removeItem: () => undefined });
    await accepted("delete", account.deleteMyAccountData(send, storage));
    await accepted("close", account.closeAccount(send, storage));
  });
});

// Some clients return the value itself and throw on failure.
function wrap(value: unknown) {
  return value && typeof value === "object" && "ok" in value
    ? value
    : { ok: true, value };
}
