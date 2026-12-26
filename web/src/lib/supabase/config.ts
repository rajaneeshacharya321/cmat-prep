// Supabase settings come from two public environment variables. When either is
// missing or malformed, accounts stay off and the site works as a guest desk.

import { isSecretKey } from "./public-key";

export type AuthConfig = { url: string; key: string };

// Supabase does not mark its session cookies Secure by itself. Off in
// development, so a phone on the home network can still try the site over http.
export function authCookies(env: string | undefined = process.env.NODE_ENV) {
  return { secure: env === "production" };
}

export function readAuthConfig(raw: {
  url: string | undefined;
  key: string | undefined;
}): AuthConfig | null {
  const url = raw.url?.trim();
  const key = raw.key?.trim();
  if (!url || !key || isSecretKey(key)) return null;
  try {
    const parsed = new URL(url);
    const local =
      parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1";
    if (
      parsed.protocol !== "https:" &&
      !(local && parsed.protocol === "http:")
    ) {
      return null;
    }
  } catch {
    return null;
  }
  return { url, key };
}

// Next only inlines NEXT_PUBLIC_ variables that are written out in full, so
// each one is named here rather than read from process.env as a whole.
export function authConfig(): AuthConfig | null {
  return readAuthConfig({
    url: process.env.NEXT_PUBLIC_SUPABASE_URL,
    key: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  });
}

// Google is a separate Supabase provider and stays hidden until the owner
// enables it in Supabase and opts in at build time.
export function googleAuthEnabled(
  raw: string | undefined = process.env.NEXT_PUBLIC_GOOGLE_AUTH_ENABLED,
): boolean {
  return raw?.trim().toLowerCase() === "true";
}

// Where to go after signing in. Only a path on this site is allowed, so the
// callback cannot be used to send someone to another address.
//
// A browser's URL parser is looser than a startsWith check: it deletes tabs and
// line breaks, and treats a backslash as a slash. So "/<tab>/evil.example" or
// "/\evil.example" would read as another site. Everything that could hide a
// second slash is refused, including after one or two rounds of percent
// decoding ("/%2Fevil.example" decodes to "//evil.example").
const HOME = "/dashboard";
const MAX_NEXT = 512;
// Controls (tab, line breaks, null), line separators and backslash. A plain
// space is fine once decoded ("?q=a%20b"), but not in the raw value.
const HIDDEN = /[\u0000-\u001f\u007f-\u009f\u2028\u2029\\]/;

function looksLikeAnotherSite(path: string, raw: boolean): boolean {
  return path.startsWith("//") || HIDDEN.test(path) || (raw && /\s/.test(path));
}

export function safeNext(next: string | null | undefined): string {
  if (!next || next.length > MAX_NEXT || !next.startsWith("/")) return HOME;
  let seen = next;
  for (let round = 0; round < 3; round += 1) {
    if (looksLikeAnotherSite(seen, round === 0)) return HOME;
    let decoded: string;
    try {
      decoded = decodeURIComponent(seen);
    } catch {
      return HOME;
    }
    if (decoded === seen) break;
    seen = decoded;
  }
  if (looksLikeAnotherSite(seen, false)) return HOME;
  return next;
}

// The address to send someone to after sign-in. safeNext should already give a
// path on this site; this resolves it and checks the origin once more, so a gap
// in the path check can never become a redirect to another site.
export function redirectTarget(
  next: string | null | undefined,
  origin: string,
): URL {
  const target = new URL(safeNext(next), origin);
  return target.origin === origin ? target : new URL(HOME, origin);
}
