// @vitest-environment node
// T-038: who may write notices, who may read them, and what is refused.
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { changeNotice } from "./notices-api";
import { parseNotice } from "./notices-client";

const EDITOR = "00000000-0000-0000-0000-00000000000e";
const STUDENT = "00000000-0000-0000-0000-00000000000a";
const folder = fileURLToPath(
  new URL("../../../supabase/migrations/", import.meta.url),
);
let db: PGlite;

async function as<T>(
  role: "anon" | "authenticated",
  who: string,
  sql: string,
  params: unknown[] = [],
  aal: "aal1" | "aal2" = who === EDITOR ? "aal2" : "aal1",
) {
  await db.query("select set_config('test.uid', $1, false)", [who]);
  await db.query("select set_config('test.aal', $1, false)", [aal]);
  await db.exec(`set role ${role}`);
  try {
    const { rows } = await db.query<{ out: T }>(sql, params);
    return rows[0]?.out as T;
  } finally {
    await db.exec("reset role");
  }
}

const notice = (over: Record<string, unknown> = {}) => ({
  title: "Forms open",
  sourceUrl: "https://example.org/notice",
  publishedOn: "2026-12-01",
  checkedOn: "2026-12-20",
  published: false,
  ...over,
});
const save = (who: string, value: unknown) =>
  as<{ id: string }>(
    "authenticated",
    who,
    "select public.editor_save_notice($1::jsonb) as out",
    [JSON.stringify(value)],
  );
const publicList = () =>
  as<unknown[]>("anon", "", "select public.list_notices() as out");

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
  for (const file of readdirSync(folder).sort()) {
    if (file.endsWith(".sql")) {
      await db.exec(readFileSync(folder + file, "utf8"));
    }
  }
  await db.exec(`insert into public.editors (user_id) values ('${EDITOR}')`);
}, 60_000);

afterAll(async () => {
  await db.close();
});

describe("notices", () => {
  it("shows only what an editor has published, to anyone", async () => {
    const { id } = await save(EDITOR, notice());
    expect(await publicList()).toEqual([]);
    await save(EDITOR, notice({ id, published: true }));
    const [shown] = (await publicList()) as unknown[];
    expect(parseNotice(shown)).toMatchObject({ id, title: "Forms open" });
    expect(shown).not.toHaveProperty("published");
  });

  it("refuses students and anonymous callers", async () => {
    await expect(save(STUDENT, notice())).rejects.toThrow("not_editor");
    await expect(
      as("anon", "", "select public.editor_list_notices() as out"),
    ).rejects.toThrow("permission denied");
    await expect(
      as("authenticated", STUDENT, "select title as out from public.notices"),
    ).rejects.toThrow("permission denied");
  });

  it("requires AAL2 before an editor can change notices", async () => {
    await expect(
      as(
        "authenticated",
        EDITOR,
        "select public.editor_list_notices() as out",
        [],
        "aal1",
      ),
    ).rejects.toThrow("editor_mfa_required");
    await expect(
      as("authenticated", EDITOR, "select public.editor_list_notices() as out"),
    ).resolves.toBeDefined();
  });

  it.each([
    { sourceUrl: "http://example.org" },
    { sourceUrl: "javascript:alert(1)" },
    { title: "  " },
    { publishedOn: "soon" },
    { checkedOn: undefined },
    { published: "yes" },
  ])("refuses %o", async (over) => {
    await expect(save(EDITOR, notice(over))).rejects.toThrow("bad_input");
  });

  it("deletes, and says when there is nothing to delete", async () => {
    const { id } = await save(EDITOR, notice());
    const remove = () =>
      as(
        "authenticated",
        EDITOR,
        "select public.editor_delete_notice($1) as out",
        [id],
      );
    await remove();
    await expect(remove()).rejects.toThrow("not_found");
  });

  it("does not pass a bad delete on to the database", async () => {
    const client = {} as Parameters<typeof changeNotice>[0];
    expect((await changeNotice(client, { delete: "x" })).status).toBe(400);
    expect((await changeNotice(client, [])).status).toBe(400);
  });
});
