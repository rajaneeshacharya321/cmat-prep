import { createBrowserClient } from "@supabase/ssr";

import type { AuthConfig } from "./config";

export function createBrowserAuthClient({ url, key }: AuthConfig) {
  return createBrowserClient(url, key);
}
