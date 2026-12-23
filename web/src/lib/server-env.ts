import { authConfig, readAuthConfig } from "@/lib/supabase/config";

// One place that says whether accounts are on. The checks themselves live in
// supabase/config.ts (https only, localhost may use http); this only turns the
// answer into a word that is safe to show.
export type AccountsState = "on" | "off";

export function accountsState(
  raw?: Parameters<typeof readAuthConfig>[0],
): AccountsState {
  const config = raw ? readAuthConfig(raw) : authConfig();
  return config ? "on" : "off";
}

export type HealthBody = { ok: true; accounts: AccountsState };

// The body of /api/health. It holds two fields and nothing else: never a key,
// an address or a setting.
export function healthBody(
  raw?: Parameters<typeof readAuthConfig>[0],
): HealthBody {
  return { ok: true, accounts: accountsState(raw) };
}
