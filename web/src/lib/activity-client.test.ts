import { describe, expect, it } from "vitest";

import { ActivityError, fetchActivity } from "./activity-client";

const answer = (status: number, body: unknown, seen: string[] = []) =>
  (async (input: unknown) => {
    seen.push(String(input));
    return new Response(JSON.stringify(body), { status });
  }) as typeof fetch;

describe("fetchActivity", () => {
  it("returns the checked answer", async () => {
    const seen: string[] = [];
    const good = {
      today: "2026-12-21",
      days: [],
      currentStreak: 0,
      longestStreak: 0,
    };
    await expect(
      fetchActivity({ days: 7, offset: 345 }, answer(200, good, seen)),
    ).resolves.toEqual(good);
    expect(seen).toEqual(["/api/activity?days=7&offset=345"]);
  });

  it("passes the server's code on", async () => {
    const fake = answer(401, { error: "not_signed_in" });
    await expect(fetchActivity({}, fake)).rejects.toMatchObject({
      code: "not_signed_in",
      status: 401,
      retryable: false,
    });
  });

  it("treats an odd answer as a server fault", async () => {
    await expect(fetchActivity({}, answer(200, {}))).rejects.toBeInstanceOf(
      ActivityError,
    );
  });

  it("says offline when the call fails", async () => {
    const down = (async () => {
      throw new Error("down");
    }) as typeof fetch;
    await expect(fetchActivity({}, down)).rejects.toMatchObject({
      code: "offline",
      retryable: true,
    });
  });
});
