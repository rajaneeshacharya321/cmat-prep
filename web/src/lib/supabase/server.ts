import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

import { authCookies, type AuthConfig } from "./config";

export async function createServerAuthClient({ url, key }: AuthConfig) {
  const store = await cookies();
  return createServerClient(url, key, {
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
