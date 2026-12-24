// Browser side of GET /api/attempts/history (queue task t63). No UI here.
// The answer is checked with the same parser as the server, so a screen only
// ever sees the listed fields.

import { parseHistory, type HistoryPage } from "./attempts-history";
import { timedFetch } from "./timed-fetch";

export class HistoryError extends Error {
  constructor(
    readonly code: string,
    readonly status: number,
  ) {
    super(code);
    this.name = "HistoryError";
  }

  // Worth another try: no connection, too many requests, or a server fault.
  // accounts_off (503) stays off until the site is set up, so it is not.
  get retryable(): boolean {
    if (this.code === "accounts_off") return false;
    return this.status === 0 || this.status === 429 || this.status >= 500;
  }
}

export async function fetchHistory(
  options: { limit?: number; before?: string | null } = {},
  fetcher: typeof fetch = timedFetch,
): Promise<HistoryPage> {
  const query = new URLSearchParams();
  if (options.limit !== undefined) query.set("limit", String(options.limit));
  if (options.before) query.set("before", options.before);
  const search = query.size > 0 ? `?${query}` : "";

  let response: Response;
  try {
    response = await fetcher(`/api/attempts/history${search}`, {
      cache: "no-store",
    });
  } catch {
    throw new HistoryError("offline", 0);
  }

  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const code = (body as { error?: unknown } | null)?.error;
    throw new HistoryError(
      typeof code === "string" ? code : "server_error",
      response.status,
    );
  }
  const page = parseHistory(body);
  if (page === null) throw new HistoryError("server_error", response.status);
  return page;
}
