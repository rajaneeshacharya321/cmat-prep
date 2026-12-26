// @vitest-environment node
// T-197 box G: who may use the editor functions, and what they refuse. Runs every
// migration in PGlite with the same stand-ins as rls-audit-db.test.ts.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const EDITOR = "00000000-0000-0000-0000-00000000000e";
const STUDENT = "00000000-0000-0000-0000-00000000000a";
const folder = fileURLToPath(
  new URL("../../../supabase/migrations/", import.meta.url),
);

let db: PGlite;

async function as<T>(
  who: string,
  sql: string,
  params: unknown[] = [],
  aal: "aal1" | "aal2" = who === EDITOR ? "aal2" : "aal1",
) {
  await db.query("select set_config('test.uid', $1, false)", [who]);
  await db.query("select set_config('test.aal', $1, false)", [aal]);
  await db.exec("set role authenticated");
  try {
    const { rows } = await db.query<{ out: T }>(sql, params);
    return rows[0]?.out as T;
  } finally {
    await db.exec("reset role");
  }
}

const question = (over: Record<string, unknown> = {}) => ({
  questionId: "QA-0001",
  section: "verbal",
  stem: "Pick A.",
  options: ["a", "b", "c", "d"],
  correct: 0,
  explanation: { answer_line: "A" },
  ...over,
});
const paper = (over: Record<string, unknown> = {}) => ({
  slug: "mock-1",
  title: "Mock 1",
  durationMinutes: 10,
  marksPerCorrect: 1,
  questions: [question()],
  ...over,
});
const save = (who: string, test: unknown) =>
  as(who, "select public.editor_save_test($1::jsonb) as out", [
    JSON.stringify(test),
  ]);
const publish = (who: string, slug: string) =>
  as(who, "select public.editor_set_published($1, true) as out", [slug]);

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
    insert into auth.users values ('${EDITOR}'), ('${STUDENT}');
  `);
  for (const name of readdirSync(folder).sort()) {
    if (name.endsWith(".sql")) {
      await db.exec(readFileSync(join(folder, name), "utf8"));
    }
  }
  await db.query("insert into public.editors (user_id) values ($1)", [EDITOR]);
}, 60_000);

afterAll(async () => {
  await db?.close();
});

describe("editor functions", () => {
  it("requires AAL2 even when the caller is an editor", async () => {
    await expect(
      as(EDITOR, "select public.editor_list_tests() as out", [], "aal1"),
    ).rejects.toThrow("editor_mfa_required");
    await expect(
      as(EDITOR, "select public.editor_list_tests() as out", [], "aal2"),
    ).resolves.toBeDefined();
  });

  it("refuse everyone who is not an editor", async () => {
    for (const call of [
      "public.editor_list_tests()",
      "public.editor_get_test('mock-1')",
      "public.editor_set_published('mock-1', true)",
      "public.editor_list_reports()",
    ]) {
      await expect(as(STUDENT, `select ${call} as out`)).rejects.toThrow(
        "not_editor",
      );
    }
    await expect(save(STUDENT, paper())).rejects.toThrow("not_editor");
    await expect(
      as(STUDENT, "select count(*) as out from public.editors"),
    ).rejects.toThrow("permission denied");
  });

  it("saves unpublished, publishes on request, and a student can take it", async () => {
    await save(EDITOR, paper());
    const start = "select public.start_attempt('mock-1') as out";
    await expect(as(STUDENT, start)).rejects.toThrow("not_found");
    await publish(EDITOR, "mock-1");
    await expect(as(STUDENT, start)).resolves.toBeTruthy();
    const read = await as<{ questions: { correct: number }[] }>(
      EDITOR,
      "select public.editor_get_test('mock-1') as out",
    );
    expect(read.questions).toHaveLength(1);
    expect(read.questions[0].correct).toBe(0);
    // Someone has started it: it can no longer be rewritten.
    await expect(save(EDITOR, paper())).rejects.toThrow("test_has_attempts");
  });

  it("refuses bad input and leaves nothing behind", async () => {
    for (const bad of [
      paper({ slug: "Bad Slug" }),
      paper({ slug: "b1", questions: [] }),
      paper({ slug: "b2", questions: [question(), question()] }),
      paper({ slug: "b3", questions: [question({ correct: 9 })] }),
      paper({ slug: "b4", questions: [question({ options: ["a"] })] }),
      paper({ slug: "b5", durationMinutes: "soon" }),
      paper({
        slug: "b6",
        questions: [question({ validUntil: "2027-13-40" })],
      }),
    ]) {
      await expect(save(EDITOR, bad)).rejects.toThrow("bad_input");
    }
    const { rows } = await db.query<{ n: number }>(
      "select count(*)::int as n from public.tests where slug like 'b%'",
    );
    expect(rows[0].n).toBe(0);
  });

  it("will not publish a test holding an expired question", async () => {
    const old = question({ validUntil: "2001-01-01" });
    await save(EDITOR, paper({ slug: "old", questions: [old] }));
    await expect(publish(EDITOR, "old")).rejects.toThrow("test_expired");
  });
});
