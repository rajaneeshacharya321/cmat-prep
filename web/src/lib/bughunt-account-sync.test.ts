import type { SupabaseClient } from "@supabase/supabase-js";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  applyExamDate,
  EXAM_DATE_KEY,
  readExamDate,
  watchExamDate,
} from "./exam-date";
import { syncProfile } from "./profile-sync-client";
import { stubBlockedStorage, stubBrowser } from "./test-support";

afterEach(() => vi.unstubAllGlobals());

function watched(change: () => void) {
  const notify = vi.fn();
  const stop = watchExamDate(notify);
  change();
  stop();
  return notify;
}

describe("exam date watchers", () => {
  // Telling them about a write that did not happen made the account sync pull
  // the same date again without end.
  it("hear nothing when nothing could be stored", () => {
    stubBlockedStorage();
    expect(
      watched(() => applyExamDate("2027-01-25", 100)),
    ).not.toHaveBeenCalled();
  });

  it("hear nothing when what is stored stays the same", () => {
    stubBrowser();
    applyExamDate("2027-01-25", 100);
    expect(
      watched(() => applyExamDate("2027-01-25", 100)),
    ).not.toHaveBeenCalled();
  });
});

describe("a date changed while the old one is being sent", () => {
  it("is kept", async () => {
    const items = stubBrowser();
    // Saved before accounts, so it has no stamp yet.
    items.set(EXAM_DATE_KEY, "2027-01-25");
    const client = {
      from: () => ({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({ data: null, error: null }),
          }),
        }),
        upsert: async () => {
          applyExamDate("2027-03-01", 9000);
          return { error: null };
        },
      }),
    } as unknown as SupabaseClient;

    await syncProfile(client, "user-1");

    expect(readExamDate()).toBe("2027-03-01");
  });
});
