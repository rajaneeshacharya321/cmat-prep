import type { SupabaseClient } from "@supabase/supabase-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { syncStudyProfile } from "./profile-sync-client";
import { STUDY_PROFILE_KEY } from "./study-profile";
import { stubBrowser } from "./test-support";

function account(row: unknown, failRead = false) {
  const sent: unknown[] = [];
  const client = {
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () =>
            failRead
              ? { data: null, error: new Error("no column") }
              : { data: row, error: null },
        }),
      }),
      upsert: async (sentRow: unknown) => {
        sent.push(sentRow);
        return { error: null };
      },
    }),
  };
  return { client: client as unknown as SupabaseClient, sent };
}

describe("syncStudyProfile", () => {
  let items: Map<string, string>;
  const local = { program: "BBA", dailyMinutes: 30, at: 100 };
  const stored = () => JSON.parse(items.get(STUDY_PROFILE_KEY) ?? "null");

  beforeEach(() => {
    items = stubBrowser();
  });
  afterEach(() => vi.unstubAllGlobals());

  it("sends nothing for a student who never chose", async () => {
    const { client, sent } = account(null);
    await syncStudyProfile(client, "u");
    expect(sent).toEqual([]);
  });

  it("sends a newer choice from this browser", async () => {
    items.set(STUDY_PROFILE_KEY, JSON.stringify(local));
    const { client, sent } = account({ study_at: 0 });
    await syncStudyProfile(client, "u");
    expect(sent).toEqual([
      { user_id: "u", program: "BBA", daily_minutes: 30, study_at: 100 },
    ]);
  });

  it("takes a newer choice from the account", async () => {
    items.set(STUDY_PROFILE_KEY, JSON.stringify(local));
    const { client, sent } = account({
      program: "BHM",
      daily_minutes: null,
      study_at: "200",
    });
    await syncStudyProfile(client, "u");
    expect(sent).toEqual([]);
    expect(stored()).toEqual({ program: "BHM", dailyMinutes: null, at: 200 });
  });

  it("changes nothing when the database cannot answer", async () => {
    items.set(STUDY_PROFILE_KEY, JSON.stringify(local));
    const { client, sent } = account(null, true);
    await syncStudyProfile(client, "u");
    expect(sent).toEqual([]);
    expect(stored()).toEqual(local);
  });
});
