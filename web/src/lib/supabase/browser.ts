import { createBrowserClient } from "@supabase/ssr";

import { timedFetch } from "../timed-fetch";
import { authCookies, type AuthConfig } from "./config";

export function createBrowserAuthClient({ url, key }: AuthConfig) {
  return createBrowserClient(url, key, {
    cookieOptions: authCookies(),
    // Without a limit a sign-in button or a sync waits for minutes on a phone
    // with one bar (timed-fetch.ts; the server side has its own in server.ts).
    global: { fetch: timedFetch },
  });
}
