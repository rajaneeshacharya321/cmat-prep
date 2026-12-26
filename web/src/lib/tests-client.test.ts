import { describe, expect, it } from "vitest";

import { TestsError, fetchTests } from "./tests-client";

const answer = (status: number, body: unknown, seen: string[] = []) =>
  (async (input: unknown) => {
    seen.push(String(input));
    return new Response(JSON.stringify(body), { status });
  }) as typeof fetch;

describe("fetchTests", () => {
  it("returns the checked answer", async () => {
    const seen: string[] = [];
    const good = { items: [] };
    await expect(fetchTests(answer(200, good, seen))).resolves.toEqual(good);
    expect(seen).toEqual(["/api/tests"]);
  });

  it("passes the server's code on", async () => {
    const fake = answer(401, { error: "not_signed_in" });
    await expect(fetchTests(fake)).rejects.toMatchObject({
      code: "not_signed_in",
      status: 401,
      retryable: false,
    });
  });

  it("does not retry when the test catalogue has not been deployed", async () => {
    await expect(
      fetchTests(answer(503, { error: "not_set_up" })),
    ).rejects.toMatchObject({
      code: "not_set_up",
      status: 503,
      retryable: false,
    });
  });

  it("treats an odd answer as a server fault", async () => {
    await expect(fetchTests(answer(200, {}))).rejects.toBeInstanceOf(
      TestsError,
    );
  });

  it("says offline when the call fails", async () => {
    const down = (async () => {
      throw new Error("down");
    }) as typeof fetch;
    await expect(fetchTests(down)).rejects.toMatchObject({
      code: "offline",
      retryable: true,
    });
  });
});
