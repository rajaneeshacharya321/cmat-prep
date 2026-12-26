// Browser side of GET /api/tests (queue task t70). No UI here. The answer is
// checked with the same parser as the server.

import type { TestList } from "./tests-api";
import { parseTestPageState } from "./tests-page-state";
import { timedFetch } from "./timed-fetch";

export class TestsError extends Error {
  constructor(
    readonly code: string,
    readonly status: number,
  ) {
    super(code);
    this.name = "TestsError";
  }

  // Worth another try: no connection, too many requests, or a server fault.
  // accounts_off and not_set_up (503) need an owner-side setup step, not retries.
  get retryable(): boolean {
    if (this.code === "accounts_off" || this.code === "not_set_up") {
      return false;
    }
    return this.status === 0 || this.status === 429 || this.status >= 500;
  }
}

export async function fetchTests(
  fetcher: typeof fetch = timedFetch,
): Promise<TestList> {
  let response: Response;
  try {
    response = await fetcher("/api/tests", { cache: "no-store" });
  } catch {
    throw new TestsError("offline", 0);
  }

  const body: unknown = await response.json().catch(() => null);
  const state = parseTestPageState(response.status, body);
  if (state.error) throw new TestsError(state.error, response.status);
  if (!state.list) throw new TestsError("server_error", response.status);
  return state.list;
}
