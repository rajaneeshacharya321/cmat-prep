// Coming back to the page a student was on when sign-in was asked for (T-231).
// The target travels as /sign-in?next=<path> and is only ever a path on this
// site (safeNext); anything else lands on the desk.

import { safeNext } from "./supabase/config";

export function signInHref(from: string | null | undefined): string {
  const next = safeNext(from);
  // The front page and the sign-in page are not places to be sent back to.
  const plain =
    next === safeNext(null) || /^\/(sign-in([/?]|$)|$|\?)/.test(next);
  return plain ? "/sign-in" : `/sign-in?next=${encodeURIComponent(next)}`;
}

// search is window.location.search on the sign-in page.
export function nextFromSearch(search: string): string {
  return safeNext(new URLSearchParams(search).get("next"));
}

// The address Google and the email link send people back to.
export function callbackUrl(origin: string, search: string): string {
  const next = nextFromSearch(search);
  return `${origin}/auth/callback?next=${encodeURIComponent(next)}`;
}
