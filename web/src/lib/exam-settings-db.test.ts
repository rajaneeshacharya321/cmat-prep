// @vitest-environment node
// The exam_settings migration and its reader (T-036, T-197 box F).
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { mockFormat } from "./exam-settings";
import { examSettingsFromRow, readExamSettings } from "./exam-settings-db";

const migration = readFileSync(
  fileURLToPath(
    new URL(
      "../../../supabase/migrations/20261224000200_exam_settings.sql",
      import.meta.url,
    ),
  ),
  "utf8",
);

let db: PGlite;
const current = async () =>
  (
    await db.query<{ out: Record<string, unknown> }>(
      "select public.get_exam_settings() as out",
    )
  ).rows[0]?.out;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon;
    create role authenticated;
    create schema auth;
    create function auth.uid() returns uuid language sql stable
      as $$ select '00000000-0000-0000-0000-00000000000a'::uuid $$;
  `);
  await db.exec(migration);
}, 60_000);

afterAll(async () => {
  await db?.close();
});

describe("exam_settings in the database", () => {
  it("starts as the same format as the constant", async () => {
    expect(examSettingsFromRow(await current())).toEqual(mockFormat);
  });

  it("keeps a changed row when the migration runs again", async () => {
    await db.exec("update public.exam_settings set duration_minutes = 100");
    await db.exec(migration);
    expect(examSettingsFromRow(await current())?.durationMinutes).toBe(100);
  });

  it("refuses an unverified row without its label", async () => {
    await expect(
      db.exec("update public.exam_settings set label = null"),
    ).rejects.toThrow(/check constraint/);
  });
});

describe("readExamSettings", () => {
  const client = (answer: () => Promise<unknown>) =>
    ({ rpc: answer }) as unknown as Parameters<typeof readExamSettings>[0];

  it("uses the row when it is sound", async () => {
    const row = { ...(await current()), duration_minutes: 75 };
    const format = await readExamSettings(
      client(async () => ({ data: row, error: null })),
    );
    expect(format.durationMinutes).toBe(75);
  });

  it("falls back to the constant otherwise", async () => {
    const row = await current();
    const answers = [
      async () => ({ data: null, error: null }),
      async () => ({ data: row, error: { message: "no" } }),
      async () => ({ data: { ...row, sections: [] }, error: null }),
      async () => ({ data: { ...row, sections: [{ id: 1 }] }, error: null }),
      async () => ({ data: { ...row, sources: "S1" }, error: null }),
      async () => {
        throw new Error("offline");
      },
    ];
    for (const answer of answers) {
      expect(await readExamSettings(client(answer))).toBe(mockFormat);
    }
    expect(await readExamSettings(null)).toBe(mockFormat);
  });
});
