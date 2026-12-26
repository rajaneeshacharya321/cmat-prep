import { afterEach, describe, expect, it, vi } from "vitest";

import { createAttemptClient } from "./attempt-client";
import { fetchEditorTest } from "./editor-tests-client";
import { fetchTests } from "./tests-client";

afterEach(() => vi.unstubAllGlobals());

// Saves are sent one at a time: a request with no time limit holds back every
// later answer until the browser gives up, which can take minutes.
describe("test-taking requests", () => {
  const signals = () => {
    const seen: (AbortSignal | null | undefined)[] = [];
    vi.stubGlobal("fetch", async (_: unknown, init?: RequestInit) => {
      seen.push(init?.signal);
      throw new DOMException("gave up", "TimeoutError");
    });
    return seen;
  };

  it("carry a time limit when a test is started", async () => {
    const seen = signals();
    await expect(createAttemptClient().start("demo")).rejects.toMatchObject({
      code: "network",
    });
    expect(seen[0]).toBeInstanceOf(AbortSignal);
  });

  it("carry a time limit when the tests are listed", async () => {
    const seen = signals();
    await expect(fetchTests()).rejects.toThrow();
    expect(seen[0]).toBeInstanceOf(AbortSignal);
  });

  it("carry a time limit when an editor opens a test", async () => {
    const seen = signals();
    await expect(fetchEditorTest("demo")).resolves.toMatchObject({ ok: false });
    expect(seen[0]).toBeInstanceOf(AbortSignal);
  });
});
