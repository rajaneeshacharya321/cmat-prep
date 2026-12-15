import type { SupabaseClient } from "@supabase/supabase-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { EXAM_DATE_AT_KEY, EXAM_DATE_KEY } from "./exam-date";
import { syncProfile } from "./profile-sync-client";
import { stubBrowser } from "./test-support";

const NOW = 5000;
const USER = "user-1";

type AccountRow = { exam_date: unknown; exam_date_at: unknown };

// Stands in for the two Supabase calls syncProfile makes: reading this user's
// row of profiles, and upserting it. A failure makes that call return an error.
// asked and sent list what the sync did.
function fakeAccount(row: AccountRow | null, failure?: "read" | "send") {
  const asked: unknown[] = [];
  const sent: unknown[] = [];
  const client = {
    from: (table: string) => ({
      select: (columns: string) => ({
        eq: (column: string, value: string) => ({
          maybeSingle: async () => {
            asked.push({ table, columns, column, value });
            return failure === "read"
              ? { data: null, error: new Error("offline") }
              : { data: row, error: null };
          },
        }),
      }),
      upsert: async (sentRow: unknown, options: unknown) => {
        sent.push({ table, row: sentRow, options });
        return { error: failure === "send" ? new Error("offline") : null };
      },
    }),
  };
  return { client: client as unknown as SupabaseClient, asked, sent };
}

// What one upsert of this date and moment looks like.
function upsertOf(date: string | null, at: number) {
  return {
    table: "profiles",
    row: { user_id: USER, exam_date: date, exam_date_at: at },
    options: { onConflict: "user_id" },
  };
}

describe("syncProfile", () => {
  let items: Map<string, string>;

  // What this browser holds before the sync. at 0 leaves the date unstamped.
  function seed(date: string | null, at: number) {
    if (date !== null) items.set(EXAM_DATE_KEY, date);
    if (at > 0) items.set(EXAM_DATE_AT_KEY, String(at));
  }

  beforeEach(() => {
    items = stubBrowser();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("asks for this user's own row, and only the exam date", async () => {
    const account = fakeAccount(null);
    await syncProfile(account.client, USER);
    expect(account.asked).toEqual([
      {
        table: "profiles",
        columns: "exam_date, exam_date_at",
        column: "user_id",
        value: USER,
      },
    ]);
  });

  it("does nothing when neither side has a date", async () => {
    const account = fakeAccount(null);
    await syncProfile(account.client, USER);
    expect(account.sent).toEqual([]);
    expect(items.size).toBe(0);
  });

  it("sends a date saved before accounts and stamps it, so it goes only once", async () => {
    seed("2027-01-25", 0);
    const account = fakeAccount(null);
    await syncProfile(account.client, USER);
    expect(account.sent).toEqual([upsertOf("2027-01-25", NOW)]);
    expect(items.get(EXAM_DATE_AT_KEY)).toBe(String(NOW));

    const next = fakeAccount({ exam_date: "2027-01-25", exam_date_at: NOW });
    await syncProfile(next.client, USER);
    expect(next.sent).toEqual([]);
  });

  it("keeps such a date unstamped when the send fails, so the next sync tries again", async () => {
    seed("2027-01-25", 0);
    const account = fakeAccount(null, "send");
    await syncProfile(account.client, USER);
    expect(account.sent).toHaveLength(1);
    expect(items.has(EXAM_DATE_AT_KEY)).toBe(false);
  });

  it("sends a date that was taken off before the account had a row", async () => {
    seed(null, 900);
    const account = fakeAccount(null);
    await syncProfile(account.client, USER);
    expect(account.sent).toEqual([upsertOf(null, 900)]);
    expect(items.get(EXAM_DATE_AT_KEY)).toBe("900");
  });

  it("takes the account's date when it is newer", async () => {
    seed("2027-01-25", 100);
    const account = fakeAccount({ exam_date: "2027-02-10", exam_date_at: 200 });
    await syncProfile(account.client, USER);
    expect(account.sent).toEqual([]);
    expect(items.get(EXAM_DATE_KEY)).toBe("2027-02-10");
    expect(items.get(EXAM_DATE_AT_KEY)).toBe("200");
  });

  it("takes the account's empty date when that is newer", async () => {
    seed("2027-01-25", 100);
    const account = fakeAccount({ exam_date: null, exam_date_at: 200 });
    await syncProfile(account.client, USER);
    expect(account.sent).toEqual([]);
    expect(items.has(EXAM_DATE_KEY)).toBe(false);
    expect(items.get(EXAM_DATE_AT_KEY)).toBe("200");
  });

  it("lets the account win over a date that was never stamped", async () => {
    seed("2027-01-25", 0);
    const account = fakeAccount({ exam_date: "2027-02-10", exam_date_at: 200 });
    await syncProfile(account.client, USER);
    expect(account.sent).toEqual([]);
    expect(items.get(EXAM_DATE_KEY)).toBe("2027-02-10");
    expect(items.get(EXAM_DATE_AT_KEY)).toBe("200");
  });

  it("sends this browser's date when it is newer, with its own moment", async () => {
    seed("2027-02-10", 300);
    const account = fakeAccount({ exam_date: "2027-01-25", exam_date_at: 200 });
    await syncProfile(account.client, USER);
    expect(account.sent).toEqual([upsertOf("2027-02-10", 300)]);
    expect(items.get(EXAM_DATE_KEY)).toBe("2027-02-10");
    expect(items.get(EXAM_DATE_AT_KEY)).toBe("300");
  });

  it("changes nothing when both are from the same moment", async () => {
    seed("2027-01-25", 200);
    const account = fakeAccount({ exam_date: "2027-01-25", exam_date_at: 200 });
    await syncProfile(account.client, USER);
    expect(account.sent).toEqual([]);
    expect(items.get(EXAM_DATE_KEY)).toBe("2027-01-25");
    expect(items.get(EXAM_DATE_AT_KEY)).toBe("200");
  });

  it("reads the account's moment whether it arrives as a number or as text", async () => {
    seed("2027-01-25", 100);
    const account = fakeAccount({
      exam_date: "2027-02-10",
      exam_date_at: "200",
    });
    await syncProfile(account.client, USER);
    expect(items.get(EXAM_DATE_KEY)).toBe("2027-02-10");
    expect(items.get(EXAM_DATE_AT_KEY)).toBe("200");
  });

  it("treats a date it cannot read as no date", async () => {
    seed("2027-01-25", 100);
    const account = fakeAccount({ exam_date: "soon", exam_date_at: 200 });
    await syncProfile(account.client, USER);
    expect(items.has(EXAM_DATE_KEY)).toBe(false);
    expect(items.get(EXAM_DATE_AT_KEY)).toBe("200");
  });

  it("treats a missing moment as never changed", async () => {
    seed("2027-02-10", 100);
    const account = fakeAccount({
      exam_date: "2027-01-25",
      exam_date_at: null,
    });
    await syncProfile(account.client, USER);
    expect(account.sent).toEqual([upsertOf("2027-02-10", 100)]);
  });

  it("leaves this browser as it was when the account cannot be read", async () => {
    seed("2027-01-25", 100);
    const account = fakeAccount(
      { exam_date: "2027-02-10", exam_date_at: 200 },
      "read",
    );
    await syncProfile(account.client, USER);
    expect(account.sent).toEqual([]);
    expect(items.get(EXAM_DATE_KEY)).toBe("2027-01-25");
    expect(items.get(EXAM_DATE_AT_KEY)).toBe("100");
  });
});
