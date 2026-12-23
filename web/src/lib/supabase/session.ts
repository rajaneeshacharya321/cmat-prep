// The Supabase browser library is large (about 68 KB gzipped, T-171), and a
// guest never needs it. It is loaded only when there is a session to look after,
// or when someone presses a sign-in button.
import type { AuthConfig } from "./config";

// @supabase/ssr keeps the session in cookies named sb-<project>-auth-token,
// split into .0, .1 when long. The "-code-verifier" cookie of a half-done
// sign-in is not a session.
const SESSION_COOKIE = /(?:^|;\s*)sb-[^=;]+-auth-token(?:\.\d+)?=/;

export function hasSessionCookie(cookies: string): boolean {
  return SESSION_COOKIE.test(cookies);
}

export async function loadBrowserAuthClient(config: AuthConfig) {
  const { createBrowserAuthClient } = await import("./browser");
  return createBrowserAuthClient(config);
}

// Calls start() once, as soon as there is a session cookie: now, or when the
// visitor comes back to this tab after signing in somewhere else. Returns a
// function that stops waiting.
export function whenSession(start: () => void): () => void {
  if (hasSessionCookie(document.cookie)) {
    start();
    return () => {};
  }
  const stop = () => {
    window.removeEventListener("focus", check);
    document.removeEventListener("visibilitychange", check);
  };
  function check() {
    if (!hasSessionCookie(document.cookie)) return;
    stop();
    start();
  }
  window.addEventListener("focus", check);
  document.addEventListener("visibilitychange", check);
  return stop;
}
