"use client";

import Link from "next/link";

import { authConfig } from "@/lib/supabase/config";
import { loadBrowserAuthClient } from "@/lib/supabase/session";
import { useSignedIn } from "@/lib/supabase/use-signed-in";

// The header's account button. It reads "Sign in" until Supabase reports a
// session, then "Sign out". With accounts off it is always the Sign in link,
// so the guest desk looks the same as before.
export function AccountLink({ className }: { className: string }) {
  const signedIn = useSignedIn();

  if (!signedIn) {
    return (
      <Link className={className} href="/sign-in">
        Sign in
      </Link>
    );
  }

  const signOut = async () => {
    const config = authConfig();
    if (config) await (await loadBrowserAuthClient(config)).auth.signOut();
  };

  return (
    <button type="button" className={className} onClick={signOut}>
      Sign out
    </button>
  );
}
