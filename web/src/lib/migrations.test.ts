import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

// The SQL in supabase/migrations is run by hand in the Supabase SQL editor, so
// running a file twice must be harmless. The check reads a file as text: a table
// or index is made "if not exists", and a policy, which has no such form, is
// dropped on the line before it is created. Add a rule here when a migration
// starts using a new kind of statement.

// What would stop this SQL from being run twice, in words; empty when nothing.
function problems(sqlText: string): string[] {
  const list = sqlText
    .replace(/--.*$/gm, "")
    .split(";")
    .map((sql) => sql.replace(/\s+/g, " ").trim())
    .filter((sql) => sql !== "");

  const found: string[] = [];
  list.forEach((sql, at) => {
    const made = /^create (unique )?(table|index) (if not exists )?/i.exec(sql);
    if (made !== null && made[3] === undefined) {
      found.push(`"${sql.slice(0, 50)}" is not made "if not exists"`);
    }
    const policy = /^create policy ("[^"]+"|\w+) on (\S+) /i.exec(sql);
    if (policy !== null) {
      const drop = `drop policy if exists ${policy[1]} on ${policy[2]}`;
      if (list[at - 1]?.toLowerCase() !== drop.toLowerCase()) {
        found.push(`policy ${policy[1]} is not dropped first`);
      }
    }
  });
  return found;
}

describe("the check for SQL that can be run twice", () => {
  it("accepts a table, an index and a policy made the safe way", () => {
    expect(
      problems(`
        -- a comment that mentions create table nothing;
        create table if not exists public.things (id int);
        create unique index if not exists things_id on public.things (id);
        alter table public.things enable row level security;
        drop policy if exists "things: read" on public.things;
        create policy "things: read" on public.things for select using (true);
      `),
    ).toEqual([]);
  });
  it("reports a table or index made without if not exists", () => {
    expect(problems("create table public.things (id int);")).toHaveLength(1);
    expect(
      problems("create index things_id on public.things (id);"),
    ).toHaveLength(1);
  });
  it("reports a policy that is not dropped just before it is created", () => {
    expect(
      problems(
        `create policy "things: read" on public.things for select using (true);`,
      ),
    ).toHaveLength(1);
    expect(
      problems(`
        drop policy if exists "things: other" on public.things;
        create policy "things: read" on public.things for select using (true);
      `),
    ).toHaveLength(1);
  });
});

const folder = fileURLToPath(
  new URL("../../../supabase/migrations/", import.meta.url),
);
const files = readdirSync(folder)
  .filter((name) => name.endsWith(".sql"))
  .sort();
const setupCheck = readFileSync(
  join(folder, "..", "checks", "setup-check.sql"),
  "utf8",
);

describe("supabase migrations", () => {
  it("are found", () => {
    expect(files.length).toBeGreaterThan(0);
  });
  it.each(files)("%s is safe to run again", (name) => {
    expect(problems(readFileSync(join(folder, name), "utf8"))).toEqual([]);
  });
  it.each(files)("%s has a live setup-check predicate", (name) => {
    expect(setupCheck).toContain(name.slice(0, -4));
  });
});
