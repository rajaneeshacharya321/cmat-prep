export type AttemptPrefetchResponse = {
  status: number;
  json(): Promise<unknown>;
};

export type AttemptPrefetch = {
  id: string;
  request: Promise<AttemptPrefetchResponse>;
  at: number;
};

/** An early GET older than this is from an earlier visit, not this page load. */
export const PREFETCH_MAX_AGE_MS = 30_000;

export type AttemptPrefetchHolder = {
  __cmatAttemptPrefetch?: AttemptPrefetch;
  __cmatAttemptPrefetchClosed?: boolean;
};

/**
 * Takes the early GET off the window and tells a script that has not run yet
 * to stay quiet.
 */
export function takeAttemptPrefetch(
  holder: AttemptPrefetchHolder,
  now: number = Date.now(),
): AttemptPrefetch | undefined {
  const found = holder.__cmatAttemptPrefetch;
  delete holder.__cmatAttemptPrefetch;
  holder.__cmatAttemptPrefetchClosed = true;
  return found && now - found.at <= PREFETCH_MAX_AGE_MS ? found : undefined;
}

export type AttemptFetch = (
  input: string,
  init?: {
    method?: string;
    headers?: Record<string, string>;
    body?: string;
  },
) => Promise<AttemptPrefetchResponse>;

/**
 * Reuses the route-scoped early GET once. Every other request falls through
 * to the normal authenticated fetch path.
 */
export function withAttemptPrefetch(
  id: string,
  prefetch: AttemptPrefetch | undefined,
  fallback: AttemptFetch,
): AttemptFetch {
  let consumed = false;
  const expected = `/api/attempts/${id}`;
  return (input, init) => {
    if (
      !consumed &&
      prefetch?.id === id &&
      input === expected &&
      (init?.method ?? "GET").toUpperCase() === "GET"
    ) {
      consumed = true;
      return prefetch.request;
    }
    return fallback(input, init);
  };
}
