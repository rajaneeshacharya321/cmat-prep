// Browser side of GET /api/tests (queue task t70). No UI here. The answer is
// checked with the same parser as the server.

import { parseTestList, type TestList } from "./tests-api";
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
  // accounts_off (503) stays off until the site is set up, so it is not.
  get retryable(): boolean {
    if (this.code === "accounts_off") return false;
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
  if (!response.ok) {
    const code = (body as { error?: unknown } | null)?.error;
    throw new TestsError(
      typeof code === "string" ? code : "server_error",
      response.status,
    );
  }
  const list = parseTestList(body);
  if (list === null) throw new TestsError("server_error", response.status);
  return list;
}
