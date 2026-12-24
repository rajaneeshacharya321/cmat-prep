"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import type { MouseEvent } from "react";

import { signInHref } from "@/lib/after-sign-in";

import { authConfig } from "@/lib/supabase/config";
import { loadBrowserAuthClient } from "@/lib/supabase/session";
import { useSignedIn } from "@/lib/supabase/use-signed-in";

// The header's account button. It reads "Sign in" until Supabase reports a
// session, then "Sign out". With accounts off it is always the Sign in link,
// so the guest desk looks the same as before.
export function AccountLink({ className }: { className: string }) {
  const signedIn = useSignedIn();
  const router = useRouter();

  // Read at the click, so the header needs no path while it is prerendered.
  const signIn = (event: MouseEvent) => {
    if (event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    router.push(signInHref(window.location.pathname));
  };

  if (!signedIn) {
    return (
      <Link className={className} href="/sign-in" onClick={signIn}>
        Sign in
      </Link>
    );
  }

  const signOut = async () => {
    const config = authConfig();
    if (!config) return;
    const supabase = await loadBrowserAuthClient(config);
    // This browser only. The default also ends every other device's session,
    // and keeps this one signed in when Supabase cannot be reached: on a shared
    // computer the button would then do nothing.
    await supabase.auth.signOut({ scope: "local" });
  };

  return (
    <button type="button" className={className} onClick={signOut}>
      Sign out
    </button>
  );
}
