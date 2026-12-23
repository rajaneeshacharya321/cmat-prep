import { createBrowserClient } from "@supabase/ssr";

import { authCookies, type AuthConfig } from "./config";

export function createBrowserAuthClient({ url, key }: AuthConfig) {
  return createBrowserClient(url, key, { cookieOptions: authCookies() });
}
