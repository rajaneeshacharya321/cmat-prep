// @vitest-environment node
// "Download my data" carries the time kept for each question (t404).
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { PGlite } from "@electric-sql/pglite";
import { describe, expect, it } from "vitest";

const STUDENT = "00000000-0000-0000-0000-00000000000a";
const EDITOR = "00000000-0000-0000-0000-00000000000e";
const folder = fileURLToPath(
  new URL("../../../supabase/migrations/", import.meta.url),
);

describe("export_my_data", () => {
  it("gives the seconds spent on each answer", async () => {
    const db = new PGlite();
    const as = async (
      who: string,
      call: string,
      params: unknown[] = [],
      aal: "aal1" | "aal2" = who === EDITOR ? "aal2" : "aal1",
    ) => {
      await db.query("select set_config('test.uid', $1, false)", [who]);
      await db.query("select set_config('test.aal', $1, false)", [aal]);
      await db.exec("set role authenticated");
      try {
        const { rows } = await db.query<{ out: unknown }>(
          `select ${call} as out`,
          params,
        );
        return rows[0]?.out;
      } finally {
        await db.exec("reset role");
      }
    };
    try {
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
      await db.query("insert into public.editors (user_id) values ($1)", [
        EDITOR,
      ]);
      await as(EDITOR, "public.editor_save_test($1::jsonb)", [
        JSON.stringify({
          slug: "time",
          title: "Time",
          durationMinutes: 10,
          marksPerCorrect: 1,
          marksLostPerWrong: 0,
          questions: [
            {
              questionId: "QA-0001",
              section: "verbal",
              stem: "Question",
              options: ["a", "b", "c", "d"],
              correct: 0,
              explanation: {},
            },
          ],
        }),
      ]);
      await as(EDITOR, "public.editor_set_published('time', true)");
      const open = (await as(STUDENT, "public.start_attempt('time')")) as {
        id: string;
      };
      await as(STUDENT, "public.submit_attempt($1)", [open.id]);
      // An answer row with a known time, however the app came to record it.
      await db.query(
        `insert into public.attempt_answers (attempt_id, position, chosen, client_seq, seconds_spent)
         values ($1, 1, 0, 1, 42)
         on conflict (attempt_id, position) do update set seconds_spent = 42`,
        [open.id],
      );

      const out = (await as(STUDENT, "public.export_my_data()")) as {
        attempts: { answers: { secondsSpent: number }[] }[];
      };
      expect(out.attempts[0].answers[0].secondsSpent).toBe(42);
    } finally {
      await db.close();
    }
  }, 60_000);
});
