"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { createBrowserAuthClient } from "@/lib/supabase/browser";
import { authConfig } from "@/lib/supabase/config";

// The header's account button. It reads "Sign in" until Supabase reports a
// session, then "Sign out". With accounts off it is always the Sign in link,
// so the guest desk looks the same as before.
export function AccountLink({ className }: { className: string }) {
  const [signedIn, setSignedIn] = useState(false);

  useEffect(() => {
    const config = authConfig();
    if (!config) return;
    const supabase = createBrowserAuthClient(config);
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      setSignedIn(session !== null);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  if (!signedIn) {
    return (
      <Link className={className} href="/sign-in">
        Sign in
      </Link>
    );
  }

  const signOut = async () => {
    const config = authConfig();
    if (config) await createBrowserAuthClient(config).auth.signOut();
  };

  return (
    <button type="button" className={className} onClick={signOut}>
      Sign out
    </button>
  );
}
