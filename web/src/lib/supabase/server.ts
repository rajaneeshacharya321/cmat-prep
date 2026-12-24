import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

import { authCookies, type AuthConfig } from "./config";

// Without a limit an unreachable or paused database leaves a route hanging until
// the host kills it. Shorter than the browser's 20 s (timed-fetch.ts), so the
// screen still gets the route's own answer.
export const SERVER_TIMEOUT_MS = 15_000;

export function serverFetch(
  input: RequestInfo | URL,
  init?: RequestInit,
): Promise<Response> {
  const limit = AbortSignal.timeout(SERVER_TIMEOUT_MS);
  return fetch(input, {
    ...init,
    signal: init?.signal ? AbortSignal.any([init.signal, limit]) : limit,
  });
}

export async function createServerAuthClient({ url, key }: AuthConfig) {
  const store = await cookies();
  return createServerClient(url, key, {
    global: { fetch: serverFetch },
    cookieOptions: authCookies(),
    cookies: {
      getAll() {
        return store.getAll();
      },
      setAll(list) {
        for (const { name, value, options } of list) {
          store.set(name, value, options);
        }
      },
    },
  });
}
