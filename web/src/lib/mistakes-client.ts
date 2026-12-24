// Browser side of GET /api/mistakes. No UI here. The answer is checked with the
// same parser as the server, so a screen only ever sees the listed fields.

import { parseMistakes, type MistakesPage } from "./mistakes-api";
import { timedFetch } from "./timed-fetch";

export class MistakesError extends Error {
  constructor(
    readonly code: string,
    readonly status: number,
  ) {
    super(code);
    this.name = "MistakesError";
  }
}

export async function fetchMistakes(
  offset = 0,
  fetcher: typeof fetch = timedFetch,
): Promise<MistakesPage> {
  let response: Response;
  try {
    response = await fetcher(
      offset > 0 ? `/api/mistakes?offset=${offset}` : "/api/mistakes",
      { cache: "no-store" },
    );
  } catch {
    throw new MistakesError("offline", 0);
  }

  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const code = (body as { error?: unknown } | null)?.error;
    throw new MistakesError(
      typeof code === "string" ? code : "server_error",
      response.status,
    );
  }
  const page = parseMistakes(body);
  if (page === null) throw new MistakesError("server_error", response.status);
  return page;
}
