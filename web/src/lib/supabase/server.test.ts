// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";

import { serverFetch } from "./server";

afterEach(() => vi.unstubAllGlobals());

const capture = () => {
  const seen: AbortSignal[] = [];
  vi.stubGlobal("fetch", async (_input: unknown, init: RequestInit) => {
    seen.push(init.signal!);
    return new Response("ok");
  });
  return seen;
};

describe("server calls to Supabase", () => {
  it("carry a time limit", async () => {
    const seen = capture();
    await serverFetch("https://example.test");
    expect(seen[0]).toBeInstanceOf(AbortSignal);
    expect(seen[0]!.aborted).toBe(false);
  });

  it("still honour the caller's own signal", async () => {
    const seen = capture();
    const own = new AbortController();
    await serverFetch("https://example.test", { signal: own.signal });
    own.abort();
    expect(seen[0]!.aborted).toBe(true);
  });
});
