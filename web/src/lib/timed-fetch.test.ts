import { afterEach, describe, expect, it, vi } from "vitest";

import { fetchHistory } from "./history-client";
import { timedFetch } from "./timed-fetch";

afterEach(() => vi.unstubAllGlobals());

const spy = () => {
  const fake = vi.fn<typeof fetch>(async () => Response.json({}));
  vi.stubGlobal("fetch", fake);
  return fake;
};

describe("timedFetch", () => {
  it("adds a time limit and keeps the rest of the request", async () => {
    const fake = spy();
    await timedFetch("/api/x", { method: "POST" });
    const init = fake.mock.calls[0][1];
    expect(init?.method).toBe("POST");
    expect(init?.signal).toBeInstanceOf(AbortSignal);
  });

  it("leaves a caller's own signal alone", async () => {
    const fake = spy();
    const { signal } = new AbortController();
    await timedFetch("/api/x", { signal });
    expect(fake.mock.calls[0][1]?.signal).toBe(signal);
  });

  it("is what the clients use when none is passed in", async () => {
    const fake = spy();
    // The empty answer is refused; only the request matters here.
    await fetchHistory().catch(() => {});
    expect(fake.mock.calls[0][1]?.signal).toBeInstanceOf(AbortSignal);
  });
});
