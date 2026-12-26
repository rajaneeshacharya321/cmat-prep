// Browser side of GET /api/progress. Keep account progress separate from the
// browser-local sample sheets used by the guest desk.

import { parseProgress, type Progress } from "./progress-contract";
import { timedFetch } from "./timed-fetch";

export class ProgressError extends Error {
  constructor(
    readonly code: string,
    readonly status: number,
  ) {
    super(code);
    this.name = "ProgressError";
  }

  get retryable(): boolean {
    if (this.code === "accounts_off") return false;
    return this.status === 0 || this.status === 429 || this.status >= 500;
  }
}

export async function fetchProgress(
  fetcher: typeof fetch = timedFetch,
): Promise<Progress> {
  let response: Response;
  try {
    response = await fetcher("/api/progress", { cache: "no-store" });
  } catch {
    throw new ProgressError("offline", 0);
  }

  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const code = (body as { error?: unknown } | null)?.error;
    throw new ProgressError(
      typeof code === "string" ? code : "server_error",
      response.status,
    );
  }

  const progress = parseProgress(body);
  if (progress === null)
    throw new ProgressError("server_error", response.status);
  return progress;
}
