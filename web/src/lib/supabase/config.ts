// Supabase settings come from two public environment variables. When either is
// missing or malformed, accounts stay off and the site works as a guest desk.

export type AuthConfig = { url: string; key: string };

export function readAuthConfig(raw: {
  url: string | undefined;
  key: string | undefined;
}): AuthConfig | null {
  const url = raw.url?.trim();
  const key = raw.key?.trim();
  if (!url || !key) return null;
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

// Where to go after signing in. Only a path on this site is allowed, so the
// callback cannot be used to send someone to another address.
export function safeNext(next: string | null | undefined): string {
  if (!next || !next.startsWith("/")) return "/dashboard";
  if (next.startsWith("//") || next.includes("\\")) return "/dashboard";
  return next;
}
