// Browser side of GET /api/activity (queue task t70). No UI here. The answer is
// checked with the same parser as the server.

import { parseActivity, type Activity } from "./activity-api";
import { timedFetch } from "./timed-fetch";

export class ActivityError extends Error {
  constructor(
    readonly code: string,
    readonly status: number,
  ) {
    super(code);
    this.name = "ActivityError";
  }

  // Worth another try: no connection, too many requests, or a server fault.
  // accounts_off (503) stays off until the site is set up, so it is not.
  get retryable(): boolean {
    if (this.code === "accounts_off") return false;
    return this.status === 0 || this.status === 429 || this.status >= 500;
  }
}

export async function fetchActivity(
  options: { days?: number; offset?: number } = {},
  fetcher: typeof fetch = timedFetch,
): Promise<Activity> {
  const query = new URLSearchParams();
  if (options.days !== undefined) query.set("days", String(options.days));
  if (options.offset !== undefined) query.set("offset", String(options.offset));
  const search = query.size > 0 ? `?${query}` : "";

  let response: Response;
  try {
    response = await fetcher(`/api/activity${search}`, { cache: "no-store" });
  } catch {
    throw new ActivityError("offline", 0);
  }

  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const code = (body as { error?: unknown } | null)?.error;
    throw new ActivityError(
      typeof code === "string" ? code : "server_error",
      response.status,
    );
  }
  const activity = parseActivity(body);
  if (activity === null) {
    throw new ActivityError("server_error", response.status);
  }
  return activity;
}
