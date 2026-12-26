// @vitest-environment node
// Launch gate "No lost work" (docs/QA-RELEASE.md): 100 mocks with random network
// drops and tab closes lose zero answers. The real browser client talks to the
// real route handlers and SQL (PGlite, as in journey-db.test.ts). Seeded, so a
// failing run can be repeated. It does not stand in for a real browser's storage.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { POST as saveAnswers } from "@/app/api/attempts/[id]/answers/route";
import { GET as readAttempt } from "@/app/api/attempts/[id]/route";
import { POST as submit } from "@/app/api/attempts/[id]/submit/route";
import { POST as start } from "@/app/api/attempts/route";

import { createAttemptClient, type FetchLike } from "./attempt-client";

const session = vi.hoisted(() => ({ client: null as unknown }));
vi.mock("@/lib/supabase/server", () => ({
  createServerAuthClient: async () => session.client,
}));

const STUDENT = "00000000-0000-0000-0000-00000000000a";
const RUNS = 100;
const QUESTIONS = 12;
const folder = fileURLToPath(
  new URL("../../../supabase/migrations/", import.meta.url),
);

let db: PGlite;
const signedIn = true;
const assurance = "aal1";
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
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://soak.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_soak");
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
    values ('10000000-0000-0000-0000-000000000001', 'soak', 'Soak', 90, 1, 0, true);
    insert into public.test_questions (test_id, position, question_id, section, stem, options, kind, unit)
    select '10000000-0000-0000-0000-000000000001', n, 'q-' || n, 'Quant', 'Q' || n,
      case when n % 4 = 3 then '[]'::jsonb else '["a","b","c","d"]'::jsonb end,
      case when n % 4 = 3 then 'numeric' else 'choice' end, null
    from generate_series(0, ${QUESTIONS - 1}) n;
    insert into public.answer_keys (test_id, position, correct, correct_number, tolerance, explanation)
    select '10000000-0000-0000-0000-000000000001', n,
      case when n % 4 = 3 then null else 0 end,
      case when n % 4 = 3 then 7 else null end, 0, '"why"'::jsonb
    from generate_series(0, ${QUESTIONS - 1}) n;
  `);
}, 120_000);

afterAll(async () => {
  vi.unstubAllEnvs();
  await db?.close();
});

// mulberry32: small and repeatable.
function random(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// The network: a request can be lost on the way there, or its answer on the
// way back (the server has then already applied it).
function network(next: () => number, address: string, lost: { count: number }) {
  const fetcher: FetchLike = async (input, init) => {
    const roll = next();
    if (roll < 0.12) {
      lost.count += 1;
      throw new TypeError("request lost");
    }
    const request = new Request(`https://cmat.test${input}`, {
      method: init?.method,
      body: init?.body,
      headers: { ...init?.headers, "x-forwarded-for": address },
    });
    const id = input.split("/")[3] ?? "";
    const context = { params: Promise.resolve({ id }) };
    const response = input.endsWith("/answers")
      ? await saveAnswers(request, context)
      : input.endsWith("/submit")
        ? await submit(request, context)
        : init?.method === "POST"
          ? await start(request)
          : await readAttempt(request, context);
    if (roll > 0.88) {
      lost.count += 1;
      throw new TypeError("reply lost");
    }
    return response;
  };
  return fetcher;
}

type Answer = {
  chosen: number | null;
  number: number | null;
  flagged: boolean;
};

async function persist<T>(work: () => Promise<T>): Promise<T> {
  for (let tries = 0; ; tries += 1) {
    try {
      return await work();
    } catch (error) {
      if (tries === 20) throw error;
    }
  }
}

async function mock(run: number, seen: { lost: number; closed: number }) {
  const next = random(run + 1);
  const lost = { count: 0 };
  const fetcher = network(next, `10.1.${run >> 8}.${run & 255}`, lost);
  const clientId = crypto.randomUUID();
  const open = async () => {
    const client = createAttemptClient({ fetch: fetcher, clientId });
    await persist(() => client.start("soak"));
    return client;
  };
  let client = await open();
  const wanted = new Map<number, Answer>();
  for (let step = 0; step < 30; step += 1) {
    const position = Math.floor(next() * QUESTIONS);
    const numeric = position % 4 === 3;
    const answer: Answer = {
      chosen: numeric ? null : Math.floor(next() * 4),
      number: numeric ? Math.floor(next() * 100) : null,
      flagged: next() < 0.2,
    };
    client.answer(
      position,
      answer.chosen,
      answer.flagged,
      numeric ? answer.number : undefined,
    );
    wanted.set(position, answer);
    const roll = next();
    if (roll < 0.5) {
      await client.flush().catch(() => undefined);
    } else if (roll < 0.6) {
      // The tab closes, sometimes while a save is on its way. What the screen
      // had written to the browser is all the next tab gets.
      const sending = next() < 0.5 ? client.flush().catch(() => false) : null;
      const kept = JSON.stringify(client.changes);
      await sending;
      client.dispose();
      seen.closed += 1;
      client = await open();
      client.restore(JSON.parse(kept));
    }
    expect({ run, step, conflicts: client.conflicts }).toEqual({
      run,
      step,
      conflicts: [],
    });
  }
  const result = await persist(() => client.submit());
  seen.lost += lost.count;
  const { rows } = await db.query<Answer & { position: number }>(
    `select position, chosen, chosen_number::float8 as number, flagged
       from public.attempt_answers where attempt_id = $1 order by position`,
    [result.id],
  );
  expect({ run, rows }).toEqual({
    run,
    rows: [...wanted]
      .sort(([a], [b]) => a - b)
      .map(([position, answer]) => ({ position, ...answer })),
  });
  client.dispose();
  // The database allows 50 new attempts a day; this is 100 days' worth.
  await db.exec(
    "update public.attempts set started_at = started_at - interval '2 days'",
  );
}

describe("no lost work", () => {
  it(`keeps every answer over ${RUNS} mocks with drops and closed tabs`, async () => {
    const seen = { lost: 0, closed: 0 };
    for (let run = 0; run < RUNS; run += 1) await mock(run, seen);
    expect(seen.lost).toBeGreaterThan(RUNS);
    expect(seen.closed).toBeGreaterThan(RUNS);
  }, 280_000);
});
