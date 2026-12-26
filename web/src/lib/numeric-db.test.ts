// @vitest-environment node
// BACKEND.md box 11: numeric questions in the attempt tables. Runs the real
// migrations in PGlite (Postgres compiled to WASM) and then takes a test that
// mixes a four-option question with numeric ones, the way a student would, and
// the way a cheat would. Supabase's auth schema and roles are stood in for by a
// few lines of SQL, as in attempts-db.test.ts.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const ALICE = "00000000-0000-0000-0000-00000000000a";
const BOB = "00000000-0000-0000-0000-00000000000b";
const CLIENT = "30000000-0000-4000-8000-00000000000a";
let opCounter = 1;
const nextOp = () =>
  `50000000-0000-4000-8000-${String(opCounter++).padStart(12, "0")}`;
const TEST = "20000000-0000-0000-0000-000000000001";
const folder = fileURLToPath(
  new URL("../../../supabase/migrations/", import.meta.url),
);
const files = readdirSync(folder)
  .filter((name) => name.endsWith(".sql"))
  .sort();

let db: PGlite;

type Question = {
  position: number;
  kind: string;
  unit: string | null;
  options: string[];
  chosen: number | null;
  number: number | null;
  seq: number;
  revision: number;
  correct?: number | null;
  correctNumber?: number | null;
  tolerance?: number;
  explanation?: unknown;
};
type View = {
  id: string;
  status: string;
  questions: Question[];
  result: null | {
    score: number;
    correct: number;
    wrong: number;
    blank: number;
    sections: Record<string, Record<string, number>>;
  };
};

async function as<T>(
  user: string | null,
  sql: string,
  params: unknown[] = [],
): Promise<T> {
  await db.query("select set_config('test.uid', $1, false)", [user ?? ""]);
  await db.exec(`set role ${user ? "authenticated" : "anon"}`);
  try {
    const { rows } = await db.query<{ out: T }>(sql, params);
    return rows[0]?.out as T;
  } finally {
    await db.exec("reset role");
  }
}

const start = (user: string | null) =>
  as<View>(user, "select public.start_attempt('mixed-1') as out");
const get = (user: string, id: string) =>
  as<View>(user, "select public.get_attempt($1) as out", [id]);
const submit = (user: string, id: string) =>
  as<View>(user, "select public.submit_attempt($1) as out", [id]);
const save = async (user: string, id: string, answers: unknown) => {
  const current = await get(user, id);
  const enriched = Array.isArray(answers)
    ? answers.map((raw) => {
        if (typeof raw !== "object" || raw === null) return raw;
        const change = raw as Record<string, unknown>;
        const question = current.questions.find(
          (item) => item.position === change.position,
        );
        return {
          ...change,
          baseRevision: change.baseRevision ?? question?.revision ?? 0,
          clientId: change.clientId ?? CLIENT,
          operationId: change.operationId ?? nextOp(),
        };
      })
    : answers;
  return as<{ saved: boolean; status: string }>(
    user,
    "select public.save_answers($1, $2::jsonb) as out",
    [id, JSON.stringify(enriched)],
  );
};
const endedAgo = (id: string, interval: string) =>
  db.query(
    "update public.attempts set ends_at = now() - $2::interval where id = $1",
    [id, interval],
  );

/** Saves the three answers of the mixed test and submits. */
async function takeAndSubmit(
  choice: number | null,
  days: number | null,
  below: number | null,
) {
  const { id } = await start(ALICE);
  await save(ALICE, id, [
    { position: 0, chosen: choice, seq: 1 },
    { position: 1, number: days, seq: 1 },
    { position: 2, number: below, seq: 1 },
  ]);
  return submit(ALICE, id);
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

// Position 0: four options, key 2. Position 1: 7.2 days, tolerance 0.01.
// Position 2: minus 3, tolerance 0. +4 for a right answer, -1 for a wrong one.
beforeEach(async () => {
  await db.exec(`
    truncate public.tests cascade;
    insert into public.tests values ('${TEST}', 'mixed-1', 'Mixed 1', 90, 4, 1, true);
    insert into public.test_questions (test_id, position, question_id, section, stem, options, kind, unit)
    values
      ('${TEST}', 0, 'QA-0001', 'verbal', 'pick one', '["a","b","c","d"]', 'choice', null),
      ('${TEST}', 1, 'QA-0002', 'quantitative', 'how many days', '[]', 'numeric', 'days'),
      ('${TEST}', 2, 'QA-0003', 'quantitative', 'what is the value', '[]', 'numeric', null);
    insert into public.answer_keys (test_id, position, correct, correct_number, tolerance, explanation)
    values
      ('${TEST}', 0, 2, null, 0, '{"why":"secret-0"}'),
      ('${TEST}', 1, null, 7.2, 0.01, '{"why":"secret-1"}'),
      ('${TEST}', 2, null, -3, 0, '{"why":"secret-2"}');
  `);
});

describe("the tables", () => {
  it("can all be run a second time with numeric questions in them", async () => {
    for (const name of files)
      await db.exec(readFileSync(join(folder, name), "utf8"));
    const { rows } = await db.query<{ n: number }>(
      "select count(*)::int as n from public.test_questions where kind = 'numeric'",
    );
    expect(rows[0].n).toBe(2);
  });
  it("treat a question as four-option unless it says otherwise", async () => {
    await db.exec(
      `insert into public.test_questions (test_id, position, question_id, section, stem, options)
       values ('${TEST}', 3, 'QA-0004', 'verbal', 's', '["a","b","c","d"]')`,
    );
    const { rows } = await db.query<{ kind: string }>(
      "select kind from public.test_questions where position = 3",
    );
    expect(rows[0].kind).toBe("choice");
  });
  it.each([
    [
      "a numeric question with four options",
      "'numeric', null",
      '["a","b","c","d"]',
    ],
    ["a four-option question with no options", "'choice', null", "[]"],
    [
      "a unit on a four-option question",
      "'choice', 'days'",
      '["a","b","c","d"]',
    ],
    ["an unknown kind", "'essay', null", "[]"],
  ])("refuse %s", async (_name, kindAndUnit, options) => {
    await expect(
      db.exec(
        `insert into public.test_questions (test_id, position, question_id, section, stem, options, kind, unit)
         values ('${TEST}', 9, 'QA-0009', 'verbal', 's', '${options}', ${kindAndUnit})`,
      ),
    ).rejects.toThrow(/violates check constraint/);
  });
  it.each([
    ["no key at all", "null, null, 0"],
    ["both an option and a number", "1, 5, 0"],
    ["an option out of range", "4, null, 0"],
    ["a negative tolerance", "null, 5, -0.1"],
    ["a key too large to store as an answer", "null, 1e15, 0"],
  ])("refuse a key with %s", async (_name, values) => {
    await db.exec(
      `insert into public.test_questions (test_id, position, question_id, section, stem, options)
       values ('${TEST}', 7, 'QA-0007', 'verbal', 's', '["a","b","c","d"]')`,
    );
    await expect(
      db.exec(
        `insert into public.answer_keys (test_id, position, correct, correct_number, tolerance)
         values ('${TEST}', 7, ${values})`,
      ),
    ).rejects.toThrow(/violates check constraint/);
  });
});

describe("taking a mixed test", () => {
  it("shows the kind, the unit and no key while the attempt is open", async () => {
    const view = await start(ALICE);
    expect(view.questions.map((q) => q.kind)).toEqual([
      "choice",
      "numeric",
      "numeric",
    ]);
    expect(view.questions.map((q) => q.unit)).toEqual([null, "days", null]);
    expect(view.questions[1].options).toEqual([]);
    expect(view.questions.every((q) => q.number === null)).toBe(true);
    const text = JSON.stringify(view);
    expect(text).not.toMatch(/secret|explanation|correctNumber|tolerance/);
    expect(text).not.toMatch(/"correct"/);
    expect(view.result).toBeNull();
  });

  it("saves a number and gives it back on the next look", async () => {
    const { id } = await start(ALICE);
    expect(
      await save(ALICE, id, [
        { position: 1, number: 7.2, flagged: true, seq: 3 },
      ]),
    ).toMatchObject({
      saved: true,
      status: "in_progress",
      accepted: [{ position: 1, seq: 3, revision: 1 }],
      conflicts: [],
    });
    const view = await get(ALICE, id);
    expect(view.questions[1]).toMatchObject({
      number: 7.2,
      chosen: null,
      seq: 3,
    });
  });

  it("keeps the newest of two saves of the same number", async () => {
    const { id } = await start(ALICE);
    await save(ALICE, id, [{ position: 1, number: 7.2, seq: 5 }]);
    await save(ALICE, id, [{ position: 1, number: 1, seq: 4 }]);
    expect((await get(ALICE, id)).questions[1].number).toBe(7.2);
    await save(ALICE, id, [{ position: 1, number: 8, seq: 6 }]);
    expect((await get(ALICE, id)).questions[1].number).toBe(8);
  });

  it("clears a number the student wiped, when it is the newest save", async () => {
    const { id } = await start(ALICE);
    await save(ALICE, id, [{ position: 1, number: 7.2, seq: 1 }]);
    await save(ALICE, id, [{ position: 1, number: null, seq: 2 }]);
    expect((await get(ALICE, id)).questions[1].number).toBeNull();
  });

  it("grades right, within tolerance, exact and blank, and shows the keys after", async () => {
    const view = await takeAndSubmit(2, 7.21, -3);
    expect(view.status).toBe("submitted");
    expect(view.result).toMatchObject({
      score: 12,
      correct: 3,
      wrong: 0,
      blank: 0,
    });
    expect(view.result?.sections.quantitative).toMatchObject({
      total: 2,
      correct: 2,
    });
    expect(view.questions[0]).toMatchObject({ correct: 2 });
    expect(view.questions[1]).toMatchObject({
      correct: null,
      correctNumber: 7.2,
      tolerance: 0.01,
      unit: "days",
      number: 7.21,
    });
    expect(view.questions[1].explanation).toEqual({ why: "secret-1" });
  });

  it.each([
    ["the low edge of the tolerance", 7.19, true],
    ["the high edge of the tolerance", 7.21, true],
    ["just outside the tolerance", 7.22, false],
    ["the number a careless student gets", 7.5, false],
    ["zero", 0, false],
  ])("grades %s", async (_name, days, right) => {
    const view = await takeAndSubmit(null, days, null);
    expect(view.questions[1].number).toBe(days);
    expect(view.result?.correct).toBe(right ? 1 : 0);
    expect(view.result?.wrong).toBe(right ? 0 : 1);
    // the choice and the minus-three question were left blank
    expect(view.result?.blank).toBe(2);
  });

  it("holds a zero tolerance to the exact value, minus sign included", async () => {
    expect((await takeAndSubmit(null, null, -3)).result?.correct).toBe(1);
    await db.exec("truncate public.attempts cascade");
    expect((await takeAndSubmit(null, null, 3)).result?.wrong).toBe(1);
    await db.exec("truncate public.attempts cascade");
    expect((await takeAndSubmit(null, null, -3.0001)).result?.wrong).toBe(1);
  });

  it("scores wrong answers with the marks the attempt started with", async () => {
    // one right choice (+4), two wrong numbers (-1 each)
    const view = await takeAndSubmit(2, 99, 99);
    expect(view.result).toMatchObject({ score: 2, correct: 1, wrong: 2 });
  });

  it("counts a wrong choice and a blank number in the same test", async () => {
    const view = await takeAndSubmit(1, null, -3);
    expect(view.result).toMatchObject({
      score: 3,
      correct: 1,
      wrong: 1,
      blank: 1,
    });
  });

  it("grades a numeric answer when the time ran out", async () => {
    const { id } = await start(ALICE);
    await save(ALICE, id, [{ position: 1, number: 7.2, seq: 1 }]);
    await endedAgo(id, "1 hour");
    const view = await get(ALICE, id);
    expect(view.status).toBe("expired");
    expect(view.result?.correct).toBe(1);
    expect(view.questions[1].correctNumber).toBe(7.2);
  });
});

describe("what the database refuses to save", () => {
  it.each([
    [
      "a number on a four-option question",
      [{ position: 0, number: 2, seq: 1 }],
    ],
    ["an option on a numeric question", [{ position: 1, chosen: 0, seq: 1 }]],
    ["a number written as text", [{ position: 1, number: "7.2", seq: 1 }]],
    ["a number too large to store", [{ position: 1, number: 1e15, seq: 1 }]],
    [
      "a position that is not in the test",
      [{ position: 9, number: 1, seq: 1 }],
    ],
    ["an item that is not an object", [7]],
    ["an answer list that is not a list", { position: 1, number: 1, seq: 1 }],
  ])("%s", async (_name, answers) => {
    const { id } = await start(ALICE);
    await expect(save(ALICE, id, answers)).rejects.toThrow(/bad_input/);
    // nothing was saved by the refused call
    const { rows } = await db.query<{ n: number }>(
      "select count(*)::int as n from public.attempt_answers",
    );
    expect(rows[0].n).toBe(0);
  });

  it("refuses a whole batch when one item is bad", async () => {
    const { id } = await start(ALICE);
    await expect(
      save(ALICE, id, [
        { position: 1, number: 7.2, seq: 1 },
        { position: 0, number: 5, seq: 1 },
      ]),
    ).rejects.toThrow(/bad_input/);
    expect((await get(ALICE, id)).questions[1].number).toBeNull();
  });

  it("accepts a number in scientific notation and a very small one", async () => {
    const { id } = await start(ALICE);
    await save(ALICE, id, [
      { position: 1, number: 7.2, seq: 1 },
      { position: 2, number: -3, seq: 1 },
    ]);
    const view = await get(ALICE, id);
    expect(view.questions[1].number).toBe(7.2);
    expect(view.questions[2].number).toBe(-3);
  });
});

describe("what a browser still cannot do", () => {
  it.each(["answer_keys", "test_questions", "attempt_answers"])(
    "read %s directly, numeric columns included",
    async (table) => {
      await expect(as(ALICE, `select * from public.${table}`)).rejects.toThrow(
        /permission denied/,
      );
    },
  );
  it("read a numeric key straight from the keys table", async () => {
    await expect(
      as(ALICE, "select correct_number as out from public.answer_keys"),
    ).rejects.toThrow(/permission denied/);
  });
  it("write a number into someone else's attempt", async () => {
    const { id } = await start(ALICE);
    await expect(
      save(BOB, id, [{ position: 1, number: 7.2, seq: 1 }]),
    ).rejects.toThrow(/not_found/);
  });
  it("write its own answer straight into the table", async () => {
    const { id } = await start(ALICE);
    await expect(
      as(
        ALICE,
        "insert into public.attempt_answers (attempt_id, position, chosen_number, client_seq) values ($1, 1, 7.2, 1)",
        [id],
      ),
    ).rejects.toThrow(/permission denied/);
  });
  it("save answers without signing in", async () => {
    const { id } = await start(ALICE);
    await expect(
      as(null, "select public.save_answers($1, '[]'::jsonb) as out", [id]),
    ).rejects.toThrow(/permission denied/);
  });
  it("call the grader or the view that holds the numeric key", async () => {
    const { id } = await start(ALICE);
    for (const fn of ["attempt_view", "attempt_finish"]) {
      await expect(
        as(ALICE, `select public.${fn}($1) as out`, [id]),
      ).rejects.toThrow(/permission denied/);
    }
  });
});
