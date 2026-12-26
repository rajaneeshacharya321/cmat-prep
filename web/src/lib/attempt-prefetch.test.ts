import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";

import { describe, expect, it, vi } from "vitest";

import {
  PREFETCH_MAX_AGE_MS,
  takeAttemptPrefetch,
  withAttemptPrefetch,
  type AttemptPrefetch,
  type AttemptPrefetchHolder,
} from "./attempt-prefetch";

function source(path: string) {
  return readFileSync(fileURLToPath(new URL(path, import.meta.url)), "utf8");
}

// Runs the public script against a stand-in window on an attempt page.
function runScript(window: AttemptPrefetchHolder) {
  const fetch = vi.fn(async () => response);
  runInNewContext(source("../../public/attempt-prefetch.js"), {
    window: Object.assign(window, { location: { pathname: "/tests/a1" } }),
    fetch,
    AbortSignal,
  });
  return fetch;
}

const view = { id: "attempt-1" };
const response = {
  status: 200,
  json: async () => view,
};

describe("early attempt GET handoff", () => {
  it("loads a route-scoped early script without persisting private data", () => {
    const page = readFileSync(
      fileURLToPath(new URL("../app/tests/[id]/page.tsx", import.meta.url)),
      "utf8",
    );
    const script = readFileSync(
      fileURLToPath(
        new URL("../../public/attempt-prefetch.js", import.meta.url),
      ),
      "utf8",
    );

    expect(page).toContain('<script async src="/attempt-prefetch.js" />');
    expect(script).toContain('cache: "no-store"');
    expect(script).toContain("creden" + 'tials: "same-origin"');
    expect(script).toContain('method: "GET"');
    expect(script).not.toMatch(/localStorage|sessionStorage|CacheStorage/);
    expect(script).toContain("AbortSignal.timeout(20000)");
  });

  it("never calls the server from a screen without the time limit", () => {
    const runner = source("../components/exam/exam-runner.tsx");

    expect(runner).toContain("withAttemptPrefetch(id, prefetch, timedFetch)");
  });

  it("hands the early GET over once and stops a late script", () => {
    const window: AttemptPrefetchHolder = {};
    expect(runScript(window)).toHaveBeenCalledTimes(1);

    expect(takeAttemptPrefetch(window)?.id).toBe("a1");
    expect(window.__cmatAttemptPrefetch).toBeUndefined();

    expect(runScript(window)).not.toHaveBeenCalled();
    expect(takeAttemptPrefetch(window)).toBeUndefined();
  });

  it("drops an early GET left over from an earlier visit", () => {
    const window: AttemptPrefetchHolder = {
      __cmatAttemptPrefetch: {
        id: "a1",
        request: Promise.resolve(response),
        at: 1_000,
      },
    };

    expect(
      takeAttemptPrefetch(window, 1_001 + PREFETCH_MAX_AGE_MS),
    ).toBeUndefined();
  });

  it("consumes the matching no-store GET exactly once", async () => {
    const request = Promise.resolve(response);
    const prefetch: AttemptPrefetch = { id: "attempt-1", request, at: 0 };
    const fallback = vi.fn(async () => response);
    const fetch = withAttemptPrefetch("attempt-1", prefetch, fallback);

    await expect(fetch("/api/attempts/attempt-1")).resolves.toBe(response);
    await expect(fetch("/api/attempts/attempt-1")).resolves.toBe(response);

    expect(fallback).toHaveBeenCalledTimes(1);
  });

  it("does not consume a response for a different attempt", async () => {
    const prefetch: AttemptPrefetch = {
      id: "attempt-2",
      request: Promise.resolve(response),
      at: 0,
    };
    const fallback = vi.fn(async () => response);
    const fetch = withAttemptPrefetch("attempt-1", prefetch, fallback);

    await fetch("/api/attempts/attempt-1");

    expect(fallback).toHaveBeenCalledTimes(1);
  });

  it("does not consume the prefetch for a write request", async () => {
    const prefetch: AttemptPrefetch = {
      id: "attempt-1",
      request: Promise.resolve(response),
      at: 0,
    };
    const fallback = vi.fn(async () => response);
    const fetch = withAttemptPrefetch("attempt-1", prefetch, fallback);

    await fetch("/api/attempts/attempt-1", { method: "POST" });
    await fetch("/api/attempts/attempt-1");

    expect(fallback).toHaveBeenCalledTimes(1);
  });

  it("preserves a rejected offline prefetch for the existing snapshot fallback", async () => {
    const failure = new TypeError("offline");
    const prefetch: AttemptPrefetch = {
      id: "attempt-1",
      request: Promise.reject(failure),
      at: 0,
    };
    const fetch = withAttemptPrefetch(
      "attempt-1",
      prefetch,
      async () => response,
    );

    await expect(fetch("/api/attempts/attempt-1")).rejects.toBe(failure);
  });
});
