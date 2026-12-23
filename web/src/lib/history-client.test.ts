import { describe, expect, it } from "vitest";

import { fetchHistory, HistoryError } from "./history-client";

const item = {
  id: "11111111-1111-1111-1111-111111111111",
  test: "dev-roundtrip",
  title: "Round trip",
  status: "submitted",
  startedAt: "2026-12-21T01:00:00Z",
  submittedAt: "2026-12-21T01:30:00Z",
  score: 3,
  total: 5,
};

function fake(status: number, body: unknown) {
  const calls: string[] = [];
  const fetcher = (async (input: RequestInfo | URL) => {
    calls.push(String(input));
    return new Response(JSON.stringify(body), { status });
  }) as typeof fetch;
  return { calls, fetcher };
}

const failure = (promise: Promise<unknown>) =>
  promise.then(
    () => null,
    (error: unknown) => error as HistoryError,
  );

describe("fetchHistory", () => {
  it("returns a page and keeps only the listed fields", async () => {
    const { calls, fetcher } = fake(200, {
      items: [{ ...item, answerKey: 2 }],
      next: null,
    });
    const page = await fetchHistory({}, fetcher);
    expect(page).toEqual({ items: [item], next: null });
    expect(calls).toEqual(["/api/attempts/history"]);
  });

  it("sends the limit and the cursor", async () => {
    const { calls, fetcher } = fake(200, { items: [], next: null });
    const before = "2026-12-21T01:00:00.123456Z";
    await fetchHistory({ limit: 5, before }, fetcher);
    const url = new URL(calls[0], "http://site");
    expect(url.searchParams.get("limit")).toBe("5");
    expect(url.searchParams.get("before")).toBe(before);
  });

  it("passes on the server's error code", async () => {
    const { fetcher } = fake(401, { error: "not_signed_in" });
    const error = await failure(fetchHistory({}, fetcher));
    expect(error).toMatchObject({ code: "not_signed_in", status: 401 });
    expect(error?.retryable).toBe(false);
  });

  it("knows which failures are worth another try", async () => {
    const limited = fake(429, { error: "rate_limited" });
    const off = fake(503, { error: "accounts_off" });
    const down = (async () => {
      throw new TypeError("network");
    }) as typeof fetch;
    expect((await failure(fetchHistory({}, limited.fetcher)))?.retryable).toBe(
      true,
    );
    expect((await failure(fetchHistory({}, off.fetcher)))?.retryable).toBe(
      false,
    );
    const offline = await failure(fetchHistory({}, down));
    expect(offline).toMatchObject({ code: "offline", status: 0 });
    expect(offline?.retryable).toBe(true);
  });

  it("refuses a success answer with the wrong shape", async () => {
    const { fetcher } = fake(200, { items: "none" });
    const error = await failure(fetchHistory({}, fetcher));
    expect(error).toMatchObject({ code: "server_error", status: 200 });
  });
});
