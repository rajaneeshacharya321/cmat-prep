import { describe, expect, it, vi } from "vitest";

import { fetchProgress, ProgressError } from "./progress-client";

const value = {
  attempts: 3,
  timing: {
    timedQuestions: 2,
    totalSeconds: 90,
    averageSeconds: 45,
    sections: [
      {
        section: "Verbal Ability",
        timedQuestions: 2,
        totalSeconds: 90,
        averageSeconds: 45,
      },
    ],
  },
  sections: [
    {
      section: "Verbal Ability",
      total: 20,
      correct: 14,
      wrong: 4,
      blank: 2,
      recentTotal: 10,
      recentCorrect: 8,
    },
  ],
};

describe("fetchProgress", () => {
  it("fetches without cache and returns the validated account progress", async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response(JSON.stringify(value), { status: 200 }));

    await expect(fetchProgress(fetcher)).resolves.toEqual(value);
    expect(fetcher).toHaveBeenCalledWith("/api/progress", {
      cache: "no-store",
    });
  });

  it("rejects malformed successful responses", async () => {
    await expect(
      fetchProgress(
        async () =>
          new Response(JSON.stringify({ attempts: -1, sections: [] }), {
            status: 200,
          }),
      ),
    ).rejects.toMatchObject({ code: "server_error", status: 200 });
  });

  it("preserves server error codes and retry guidance", async () => {
    const ask = (status: number, code: string) =>
      fetchProgress(
        async () => new Response(JSON.stringify({ error: code }), { status }),
      );

    await expect(ask(401, "not_signed_in")).rejects.toMatchObject({
      code: "not_signed_in",
      status: 401,
    });
    await expect(ask(503, "accounts_off")).rejects.toMatchObject({
      code: "accounts_off",
      status: 503,
      retryable: false,
    });
    await expect(ask(429, "rate_limited")).rejects.toMatchObject({
      code: "rate_limited",
      status: 429,
      retryable: true,
    });
  });

  it("marks network errors as retryable", async () => {
    await expect(
      fetchProgress(async () => {
        throw new Error("offline");
      }),
    ).rejects.toBeInstanceOf(ProgressError);
    try {
      await fetchProgress(async () => {
        throw new Error("offline");
      });
    } catch (error) {
      expect(error).toMatchObject({
        code: "offline",
        status: 0,
        retryable: true,
      });
    }
  });
});
