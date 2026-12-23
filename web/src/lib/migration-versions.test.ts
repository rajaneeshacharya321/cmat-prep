// @vitest-environment node
// Two agents can pick the same migration version, which the Supabase CLI
// rejects. This fails as soon as that happens.
import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const folder = fileURLToPath(
  new URL("../../../supabase/migrations/", import.meta.url),
);
// consents and my_activity: see docs/BACKEND-ACTIVITY.md. Do not add to this list;
// give a new migration its own version instead.
const KNOWN_DUPLICATES = ["20261220001100"];

describe("migration versions", () => {
  const versions = readdirSync(folder)
    .filter((name) => name.endsWith(".sql"))
    .map((name) => name.split("_")[0]);

  it("are all 14-digit timestamps", () => {
    expect(versions.filter((v) => !/^\d{14}$/.test(v))).toEqual([]);
  });

  it("are not shared by two files", () => {
    const repeated = versions.filter((v, i) => versions.indexOf(v) !== i);
    expect(repeated).toEqual(KNOWN_DUPLICATES);
  });
});
