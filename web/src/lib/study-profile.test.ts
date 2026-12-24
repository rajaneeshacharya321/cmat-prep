import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { NO_PROFILE, parseStudyProfile, PROGRAMS } from "./study-profile";

describe("study profile", () => {
  it("reads what it wrote and refuses anything else", () => {
    const good = { program: "BBA", dailyMinutes: 45, at: 5 };
    expect(parseStudyProfile(JSON.stringify(good))).toEqual(good);
    expect(
      parseStudyProfile('{"program":"BIM","dailyMinutes":5,"at":1.5}'),
    ).toEqual(NO_PROFILE);
    expect(parseStudyProfile("not json")).toEqual(NO_PROFILE);
    expect(parseStudyProfile(null)).toEqual(NO_PROFILE);
  });

  it("offers the same programmes as the database accepts", () => {
    const sql = readFileSync(
      new URL(
        "../../../supabase/migrations/20261224000500_study_profile.sql",
        import.meta.url,
      ),
      "utf8",
    );
    const list = /check \(program in \(([^)]*)\)\)/.exec(sql)?.[1] ?? "";
    expect([...list.matchAll(/'([^']+)'/g)].map((m) => m[1])).toEqual([
      ...PROGRAMS,
    ]);
  });
});
