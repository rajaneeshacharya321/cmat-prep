// Bug hunt (T-170): student A signs out on a shared computer, student B signs
// in, and the sync sent A's sheets to B's account.
import type { SupabaseClient } from "@supabase/supabase-js";
import { afterEach, describe, expect, it, vi } from "vitest";

import { LOCAL_DATA_KEYS } from "./account-client";
import { claimBrowserData, OWNER_KEY, PERSONAL_KEYS } from "./browser-owner";
import { SHEETS_KEY } from "./desk";
import { syncSheets } from "./sheet-sync-client";
import { stubBlockedStorage, stubBrowser } from "./test-support";

const SHEET = JSON.stringify([{ at: 1000, score: 1, total: 2, weakest: null }]);

function account() {
  const upsert = vi.fn(async () => ({ error: null }));
  const client = {
    from: () => ({
      select: () => ({
        order: () => ({ limit: async () => ({ data: [], error: null }) }),
      }),
      upsert,
    }),
  } as unknown as SupabaseClient;
  return { client, upsert };
}

afterEach(() => vi.unstubAllGlobals());

describe("one browser, two students", () => {
  it("gives guest work to the first account", async () => {
    const items = stubBrowser();
    items.set(SHEETS_KEY, SHEET);
    const a = account();
    await syncSheets(a.client, "student-a");
    expect(a.upsert).toHaveBeenCalledTimes(1);
    expect(items.get(OWNER_KEY)).toBe("student-a");
  });

  it("never sends the first student's work to the second", async () => {
    const items = stubBrowser();
    items.set(SHEETS_KEY, SHEET);
    items.set(OWNER_KEY, "student-a");
    items.set("cmat-candidate", "A Student");
    items.set("cmat-sound", "off");
    const b = account();
    await syncSheets(b.client, "student-b");
    expect(b.upsert).not.toHaveBeenCalled();
    expect(items.has(SHEETS_KEY)).toBe(false);
    expect(items.has("cmat-candidate")).toBe(false);
    expect(items.get("cmat-sound")).toBe("off");
    expect(items.get(OWNER_KEY)).toBe("student-b");
  });

  it("keeps the work of the same student signing in again", () => {
    const items = stubBrowser();
    items.set(SHEETS_KEY, SHEET);
    items.set(OWNER_KEY, "student-a");
    claimBrowserData("student-a");
    expect(items.get(SHEETS_KEY)).toBe(SHEET);
  });

  it("does nothing when storage is blocked", () => {
    stubBlockedStorage();
    expect(() => claimBrowserData("student-a")).not.toThrow();
  });
});

describe("the two lists of personal keys", () => {
  // A key added to "delete my data" must also go when the account changes.
  it("stay in step", () => {
    for (const key of LOCAL_DATA_KEYS) {
      if (key !== OWNER_KEY) expect(PERSONAL_KEYS).toContain(key);
    }
  });
});
