// fetch() has no time limit of its own: on a phone with one bar a request can
// hang for minutes and the screen says "Loading" all that time. The browser's
// calls to the site give up after this long, which each caller already handles
// as "no connection".
export const REQUEST_TIMEOUT_MS = 20_000;

export function timedFetch(
  input: RequestInfo | URL,
  init?: RequestInit,
): Promise<Response> {
  return fetch(input, {
    ...init,
    signal: init?.signal ?? AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
}
